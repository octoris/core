import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { text } from 'node:stream/consumers'
import { setTimeout } from 'node:timers/promises'
import { GET, POST, json, listen, router, send, serveStatic, withBody, withHeaders } from 'octoris'

/**
 * Things that go wrong without anybody attacking: broken files, slow users, wrong
 * numbers and data that can not be sent.
 */

let root, server, port, errors

function circular () {
  const data = {}

  data.self = data

  return data
}

async function * manyChunks () {
  for (let i = 0; i < 2000; i++) {
    yield Buffer.alloc(10_000, 97)
  }
}

// Sends requests one after another over the same connection, like browsers do
function connect (t) {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })

  t.after(() => agent.destroy())

  return (url, options) => new Promise((resolve, reject) => {
    const req = http.request({ port, path: url, agent, timeout: 2000, ...options }, async res => {
      try {
        resolve({ status: res.statusCode, headers: res.headers, body: await text(res) })
      } catch (error) {
        reject(error)
      }
    })

    req.on('timeout', () => req.destroy(new Error('The server left the user waiting')))
    req.on('error', reject)
    req.end()
  })
}

before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'octoris-'))

  await mkdir(path.join(root, 'folder', 'index.html'), { recursive: true })
  await symlink(path.join(root, 'loop'), path.join(root, 'loop'))
  await writeFile(path.join(root, 'locked.txt'), 'locked')
  await chmod(path.join(root, 'locked.txt'), 0)

  server = await listen({
    port: 0,
    onError: error => {
      errors.push(error)

      return send(500, 'sorry')
    }
  }, router([
    GET('/', () => send(200, 'ok')),
    GET('/files/*', serveStatic({ root })),
    GET('/by-hand', () => ({ status: 200, headers: { 'Content-Length': '2', 'Content-Type': 'text/plain' }, body: 'ok' })),
    GET('/without-headers', () => ({ status: 200, body: 'ok' })),
    GET('/too-short', () => withHeaders({ 'Content-Length': 30 }, send(200, 'abc'))),
    GET('/too-long', () => withHeaders({ 'Content-Length': 2 }, send(200, 'abc'))),
    GET('/short-stream', () => withHeaders({ 'Content-Length': 30 }, send(200, Readable.from(['abc'])))),
    GET('/long-stream', () => withHeaders({ 'Content-Length': 2 }, send(200, Readable.from(['abc'])))),
    GET('/objects', () => send(200, Readable.from([{ a: 1 }]))),
    GET('/closes-early', () => {
      const stream = new Readable({ read () {} })

      stream.push('start')
      globalThis.setTimeout(() => stream.destroy(), 20)

      return send(200, stream)
    }),
    GET('/empty-stream', () => send(200, Readable.from([]))),
    GET('/large-stream', () => send(200, Readable.from(manyChunks()))),
    GET('/no-value', () => withHeaders({ 'X-Name': undefined }, send(200, 'ok'))),
    GET('/circular', () => json(200, circular())),
    GET('/bigint', () => json(200, 1n)),
    POST('/', withBody({}, ({ body }) => json(200, body)))
  ]))
  port = server.server.address().port
})

after(async () => {
  await server.close()
  await rm(root, { recursive: true })
})

beforeEach(() => {
  errors = []
})

test('cuts the connection when a body does not match its content length', async t => {
  const get = connect(t)

  for (const url of ['/too-short', '/too-long', '/short-stream', '/long-stream']) {
    errors = []

    await assert.rejects(get(url), { code: 'ECONNRESET' }, url)
    assert.deepEqual(errors.map(({ code }) => code), ['ERR_HTTP_CONTENT_LENGTH_MISMATCH'], url)
    assert.equal((await get('/')).body, 'ok', url)
  }
})

test('does not leave a user waiting for a file that shrinks while it is sent', async () => {
  const file = path.join(root, 'shrinks.bin')

  await writeFile(file, Buffer.alloc(30_000_000))

  const socket = net.connect(port)

  socket.on('error', () => {})
  socket.write('GET /files/shrinks.bin HTTP/1.1\r\nHost: a\r\n\r\n')
  await new Promise(resolve => socket.once('readable', resolve))
  await truncate(file, 1000)

  const closed = new Promise(resolve => socket.once('close', () => resolve('closed')))

  socket.resume()
  assert.equal(await Promise.race([closed, setTimeout(2000, 'waiting', { ref: false })]), 'closed')
})

test('sends responses that were written by hand', async t => {
  const get = connect(t)
  const { status, body, headers } = await get('/by-hand')

  assert.deepEqual([status, body, headers['content-length']], [200, 'ok', '2'])
  assert.equal((await get('/without-headers')).body, 'ok')
})

test('answers with a 500 for data that can not be sent, and keeps the connection working', async t => {
  const get = connect(t)

  for (const url of ['/no-value', '/circular', '/bigint']) {
    const { status, body } = await get(url)

    assert.deepEqual([status, body], [500, 'sorry'], url)
    assert.equal((await get('/')).body, 'ok', url)
  }

  assert.equal(errors.length, 3)
})

test('reports streams with data that can not be sent', async t => {
  const get = connect(t)

  await assert.rejects(get('/objects'), { code: 'ECONNRESET' })
  assert.equal(errors[0].code, 'ERR_INVALID_ARG_TYPE')
  assert.deepEqual([(await get('/empty-stream')).status, (await get('/')).body], [200, 'ok'])
})

test('cuts the connection when a stream closes before it is finished', async t => {
  const get = connect(t)

  await assert.rejects(get('/closes-early'), { code: 'ECONNRESET' })
  assert.equal(errors[0].code, 'ERR_STREAM_PREMATURE_CLOSE')
})

test('waits for slow users instead of keeping everything in memory', async () => {
  const socket = net.connect(port)
  const response = new Promise(resolve => server.server.once('request', (_, res) => resolve(res)))

  socket.write('GET /large-stream HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n')

  const res = await response

  // The user does not read anything yet, and the stream has 20 MB to send
  await setTimeout(200)
  assert.ok(res.writableLength < 200_000, `${res.writableLength} bytes were waiting in memory`)
  assert.ok((await text(socket)).length > 20_000_000)
})

test('answers for files and folders it is not able to serve', async t => {
  const get = connect(t)

  assert.equal((await get('/files/folder/')).status, 404)
  assert.equal((await get('/files/loop')).status, 404)

  // The admin user is allowed to read every file, and Windows can't lock one this way
  if (process.getuid?.() > 0) {
    assert.equal((await get('/files/locked.txt')).status, 500)
    assert.equal(errors[0].code, 'EACCES')
  }
})

test('reads json with a byte order mark, and json that is only null', async () => {
  for (const [body, expected] of [['\ufeff{"a":1}', { a: 1 }], ['null', null]]) {
    const res = await fetch(server.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body })

    assert.deepEqual(await res.json(), expected)
  }
})

test('listen() rejects for options that do not work', async () => {
  await assert.rejects(listen({ port: -1 }, router([])), { name: 'RangeError' })
  await assert.rejects(listen({ port: 'abc' }, router([])), { name: 'RangeError' })
  await assert.rejects(listen({ port: 0, host: 'no.such.host.invalid' }, router([])), { syscall: 'getaddrinfo' })
})
