import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createReadStream } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { Readable } from 'node:stream'
import { text } from 'node:stream/consumers'
import { setTimeout } from 'node:timers/promises'
import { withBody } from '../../lib/middleware/body.js'
import { router } from '../../lib/routing/router.js'
import { json, redirect, send, withHeaders } from '../../lib/responses/responses.js'
import { GET, POST } from '../../lib/routing/routes.js'
import { listen } from '../../lib/server/server.js'

// Starts an app on a free port and stops it again once the test is done
async function start (t, routes, options) {
  const { url, close } = await listen({ port: 0, ...options }, router(routes))

  t.after(close)

  return url
}

function fail () {
  throw new Error('secret details')
}

test('listen(options, app) answers real requests', async t => {
  const url = await start(t, [
    GET('/hi/:name', ({ params, query, headers }) => json(200, { params, query, agent: headers['x-agent'] }))
  ])
  const res = await fetch(`${url}/hi/jim?a=1&a=2&b=c%20d`, { headers: { 'X-Agent': 'test' } })

  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'application/json')
  assert.deepEqual(await res.json(), { params: { name: 'jim' }, query: { a: ['1', '2'], b: 'c d' }, agent: 'test' })
})

test('listen() counts the content length in bytes', async t => {
  const url = await start(t, [GET('/', () => send(200, 'héllo 🎉'))])
  const res = await fetch(url)

  assert.equal(res.headers.get('content-length'), '11')
  assert.equal(await res.text(), 'héllo 🎉')
})

test('listen() sends bytes, streams, redirects and repeated headers', async t => {
  const url = await start(t, [
    GET('/bytes', () => send(200, Buffer.from('bytes'))),
    GET('/stream', () => send(200, Readable.from(['str', 'eam']))),
    GET('/go', () => redirect(302, '/bytes')),
    GET('/cookies', () => withHeaders({ 'Set-Cookie': ['a=1', 'b=2'] }, send(204, '')))
  ])

  assert.equal(await (await fetch(`${url}/bytes`)).text(), 'bytes')
  assert.equal(await (await fetch(`${url}/stream`)).text(), 'stream')
  assert.equal(await (await fetch(`${url}/go`)).text(), 'bytes')

  const cookies = await fetch(`${url}/cookies`)

  assert.equal(cookies.status, 204)
  assert.equal(cookies.headers.get('content-length'), null)
  assert.deepEqual(cookies.headers.getSetCookie(), ['a=1', 'b=2'])
})

test('listen() answers HEAD without a body', async t => {
  const stream = Readable.from(['never sent'])
  const url = await start(t, [GET('/', () => send(200, 'hello')), GET('/stream', () => send(200, stream))])
  const res = await fetch(url, { method: 'HEAD' })

  assert.equal(res.headers.get('content-length'), '5')
  assert.equal(await res.text(), '')
  assert.equal((await fetch(`${url}/stream`, { method: 'HEAD' })).status, 200)
  assert.equal(stream.destroyed, true)
})

test('listen() gives handlers the node request to read the body from', async t => {
  const url = await start(t, [POST('/', async ({ raw }) => send(200, await text(raw)))])

  assert.equal(await (await fetch(url, { method: 'POST', body: 'data' })).text(), 'data')
})

test('listen() handles requests that use a full url', async t => {
  const url = await start(t, [GET('/a', ({ query }) => json(200, query))])
  const body = await new Promise((resolve, reject) => {
    http.get(url, { path: 'http://example.com/a?b=1' }, res => resolve(text(res))).on('error', reject)
  })

  assert.equal(body, '{"b":"1"}')
})

test('listen() prints errors and hides them from the user', async t => {
  const print = t.mock.method(console, 'error', () => {})
  const url = await start(t, [GET('/', fail)])
  const res = await fetch(url)

  assert.equal(res.status, 500)
  assert.equal(await res.text(), 'Something borked Jim!')
  assert.equal(print.mock.calls[0].arguments[0].message, 'secret details')
})

test('listen() lets onError decide the response', async t => {
  const url = await start(t, [GET('/a', fail)], {
    onError: (error, { path }) => json(503, { path, message: error.message })
  })
  const res = await fetch(`${url}/a`)

  assert.equal(res.status, 503)
  assert.deepEqual(await res.json(), { path: '/a', message: 'secret details' })
})

test('listen() still answers when onError fails', async t => {
  t.mock.method(console, 'error', () => {})

  const url = await start(t, [GET('/', fail)], { onError: fail })

  assert.equal((await fetch(url)).status, 500)
})

test('listen() reports handlers that do not return a response', async t => {
  const url = await start(t, [GET('/curried', () => send(200)), GET('/nothing', () => {})], {
    onError: error => send(500, error.message)
  })

  assert.match(await (await fetch(`${url}/curried`)).text(), /missing an argument/)
  assert.match(await (await fetch(`${url}/nothing`)).text(), /The handler for GET \/nothing has to return a response, but it returned undefined/)
})

test('listen() survives streams that failed before they were sent', async t => {
  function broken () {
    const stream = new Readable({ read () {} })

    stream.destroy(new Error('disk on fire'))

    return send(200, stream)
  }

  // Slow middleware gives the missing file time to fail before anything is written
  async function missing () {
    const response = send(200, createReadStream('/does/not/exist'))

    await setTimeout(50)

    return response
  }

  const errors = []
  const url = await start(t, [GET('/broken', broken), GET('/missing', missing)], {
    onError: error => {
      errors.push(error.message)

      return send(500, 'sorry')
    }
  })

  for (const path of ['/broken', '/missing']) {
    const res = await fetch(url + path)

    assert.deepEqual([res.status, await res.text()], [500, 'sorry'], path)
  }

  assert.equal(errors[0], 'disk on fire')
  assert.match(errors[1], /ENOENT/)
})

test('listen() answers with an error when a stream was already used up', async t => {
  const url = await start(t, [GET('/', async () => {
    const stream = Readable.from(['a'])

    await text(stream)

    return send(200, stream)
  })], { onError: error => send(500, error.message) })
  const res = await fetch(url, { signal: AbortSignal.timeout(2000) })

  assert.equal(res.status, 500)
  assert.match(await res.text(), /already closed/)
})

test('listen() closes a stream when the user left before it was sent', async t => {
  const stream = Readable.from(['never sent'])
  const closed = new Promise(resolve => stream.once('close', resolve))
  const user = new AbortController()
  const errors = []
  const url = await start(t, [GET('/', async ({ raw }) => {
    const left = new Promise(resolve => raw.socket.once('close', resolve))

    user.abort()
    await left

    return send(200, stream)
  })], { onError: error => errors.push(error) })

  await assert.rejects(fetch(url, { signal: user.signal }), { name: 'AbortError' })
  await Promise.race([closed, setTimeout(1000)])

  assert.equal(stream.destroyed, true)
  assert.deepEqual(errors, [])
})

test('listen() closes streams it is not able to send', async t => {
  const streams = [Readable.from(['a']), Readable.from(['b']), Readable.from(['c'])]
  const url = await start(t, [
    GET('/header', () => withHeaders({ 'x-bad': 'a\r\nb' }, send(200, streams[0]))),
    GET('/status', () => ({ ...send(200, streams[1]), status: 99 })),
    GET('/empty', () => send(204, streams[2]))
  ], { onError: () => send(500, '') })

  assert.equal((await fetch(`${url}/header`)).status, 500)
  assert.equal((await fetch(`${url}/status`)).status, 500)
  assert.equal((await fetch(`${url}/empty`)).status, 204)
  assert.deepEqual(streams.map(({ destroyed }) => destroyed), [true, true, true])
})

test('listen() cuts the connection when a stream fails halfway', async t => {
  async function * broken () {
    yield 'start'
    throw new Error('disk on fire')
  }

  const errors = []
  const url = await start(t, [GET('/', () => send(200, Readable.from(broken())))], {
    onError: error => {
      errors.push(error.message)

      return send(500, '')
    }
  })

  await assert.rejects(async () => (await fetch(url)).text())
  assert.deepEqual(errors, ['disk on fire'])
})

test('listen() cleans up and stays quiet when the user leaves early', async t => {
  async function * endless () {
    while (true) {
      yield 'more'
      await setTimeout(1)
    }
  }

  const errors = []
  const stream = Readable.from(endless())
  const url = await start(t, [GET('/', () => send(200, stream)), GET('/ok', () => send(200, 'ok'))], {
    onError: error => {
      errors.push(error)

      return send(500, '')
    }
  })
  const closed = new Promise(resolve => stream.once('close', resolve))
  const user = new AbortController()

  await fetch(url, { signal: user.signal })
  user.abort()
  await closed

  assert.equal(await (await fetch(`${url}/ok`)).text(), 'ok')
  assert.deepEqual(errors, [])
})

test('listen() rejects when the port is taken', async t => {
  const url = await start(t, [])

  await assert.rejects(listen({ port: Number(new URL(url).port) }, router([])), { code: 'EADDRINUSE' })
})

test('listen() stops uploads that never end, whatever the answer is', { timeout: 10_000 }, async t => {
  const app = router([
    GET('/', () => send(200, 'ok')),
    POST('/account', () => json(401, {})),
    POST('/users', withBody({}, () => send(200, 'ok'))),
    POST('/throw', () => { throw new Error('Oh no') })
  ])
  const { server, close } = await listen({ port: 0, onError: () => send(500, '') }, app)
  // One chunk of a million bytes, in the format for bodies without a length
  const chunk = `f4240\r\n${'x'.repeat(1_000_000)}\r\n`

  t.after(close)

  for (const [path, status] of [['/account', 401], ['/nope', 404], ['/', 405], ['/users', 415], ['/throw', 500]]) {
    const socket = net.connect(server.address().port)
    let answer = ''

    function sendMore () {
      while (!socket.destroyed && socket.write(chunk));
    }

    socket.on('error', () => {})
    socket.on('data', data => { answer += data })
    socket.on('drain', sendMore)
    socket.write(`POST ${path} HTTP/1.1\r\nHost: a\r\nContent-Type: image/png\r\nTransfer-Encoding: chunked\r\n\r\n`)
    sendMore()
    await new Promise(resolve => socket.on('close', resolve))

    assert.ok(answer.startsWith(`HTTP/1.1 ${status} `), path)
  }
})

test('listen() lets a handler answer first and read the body later', async t => {
  const size = 60_000_000
  const reads = {
    '/data': raw => new Promise(resolve => {
      let total = 0

      raw.on('data', chunk => { total += chunk.length })
      raw.on('end', () => resolve(total))
    }),
    '/for': async raw => {
      let total = 0

      for await (const chunk of raw) {
        total += chunk.length
      }

      return total
    }
  }
  let total
  const { url, close } = await listen({ port: 0 }, ({ path, raw }) => {
    total = reads[path](raw)

    return send(202, '')
  })

  t.after(close)

  for (const path of Object.keys(reads)) {
    // Sends in parts, so the answer is there long before the end of the body
    const req = http.request(url + path, { method: 'POST', headers: { 'content-length': size } })

    req.on('error', () => {})
    req.flushHeaders()

    const [res] = await once(req, 'response')

    assert.equal(res.statusCode, 202)
    req.end(Buffer.alloc(size))
    assert.equal(await total, size, path)
    res.resume()
  }
})

test('listen() can use a connection again after a body nobody read', async t => {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
  const { url, close } = await listen({ port: 0 }, ({ headers }) => send(200, headers['x-name']))

  t.after(close)
  t.after(() => agent.destroy())

  for (const name of ['first', 'second', 'third']) {
    const req = http.request(url, { method: 'POST', agent, headers: { 'x-name': name } })

    req.end('x'.repeat(200_000))

    const [res] = await once(req, 'response')

    assert.equal(await text(res), name)
    assert.equal(req.reusedSocket, name !== 'first')
  }
})
