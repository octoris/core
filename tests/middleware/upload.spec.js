import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { POST, json, listen, router, send, withBody, withUpload } from 'octoris'

const type = 'multipart/form-data; boundary=x'

// Shows everything about the form, with the files as text
async function echo ({ body, files }) {
  const shown = Object.entries(files).map(async ([field, list]) => [
    field,
    await Promise.all(list.map(async file => ({ name: file.name, type: file.type, text: await file.text() })))
  ])

  return json(200, { body, files: await Promise.all(shown) })
}

// Starts a server for a handler and gives back a function that posts to it
async function start (t, handler, options) {
  const { url, close } = await listen({ port: 0, ...options }, handler)

  t.after(close)

  return (body, headers = {}) => fetch(url, { method: 'POST', body, headers })
}

// Writes a form by hand, for things that FormData would never send
function rawForm (...parts) {
  return parts.map(([options, text]) => `--x\r\nContent-Disposition: form-data; ${options}\r\n\r\n${text}\r\n`).join('') + '--x--\r\n'
}

function makeForm (...entries) {
  const form = new FormData()

  entries.forEach(([name, value]) => form.append(name, value))

  return form
}

test('withUpload() reads fields and files', async t => {
  const post = await start(t, withUpload({}, echo))
  const res = await post(makeForm(
    ['name', 'é🎉'],
    ['tag', 'a'],
    ['tag', 'b'],
    ['photo', new File(['one'], 'é.png', { type: 'image/png' })],
    ['docs', new File(['two'], 'a.txt', { type: 'text/plain' })],
    ['docs', new File([''], 'empty.txt', { type: 'text/plain' })]
  ))

  assert.deepEqual(await res.json(), {
    body: { name: 'é🎉', tag: ['a', 'b'] },
    files: [
      ['photo', [{ name: 'é.png', type: 'image/png', text: 'one' }]],
      ['docs', [{ name: 'a.txt', type: 'text/plain', text: 'two' }, { name: 'empty.txt', type: 'text/plain', text: '' }]]
    ]
  })
})

test('withUpload() gives files that can be written to disk without changing a byte', async t => {
  const root = await mkdtemp(join(tmpdir(), 'octoris-'))
  const path = join(root, 'photo')
  // Has every byte in it, and is large enough to arrive in many parts
  const bytes = Buffer.from(Array.from({ length: 1_000_000 }, (_, i) => (i * 7 + (i >> 8)) % 256))

  t.after(() => rm(root, { recursive: true }))

  const post = await start(t, withUpload({}, async ({ files }) => {
    await writeFile(path, files.photo[0].stream())

    return send(201, '')
  }))

  assert.equal((await post(makeForm(['photo', new File([bytes], 'a.png')]))).status, 201)
  assert.ok(bytes.equals(await readFile(path)))
})

test('withUpload() leaves out file inputs that were left empty', async t => {
  const post = await start(t, withUpload({}, echo))
  const res = await post(rawForm(['name="photo"; filename=""', ''], ['name="a"', '']), { 'content-type': type })

  assert.deepEqual(await res.json(), { body: { a: '' }, files: [] })
})

test('withUpload() gives an empty form when nothing was sent', async t => {
  const post = await start(t, withUpload({}, echo))

  assert.deepEqual(await (await post()).json(), { body: {}, files: [] })
})

test('withUpload() answers with a 400 when the form is broken', async t => {
  const post = await start(t, withUpload({}, echo))
  const whole = rawForm(['name="photo"; filename="a.png"', 'abc'])

  for (const [body, contentType] of [
    [whole.slice(0, -10), type],
    ['nonsense', type],
    [whole, 'multipart/form-data'],
    [whole, 'multipart/form-data; boundary=other'],
    ['--x\r\nContent-Type: text/plain\r\n\r\na\r\n--x--\r\n', type]
  ]) {
    assert.equal((await post(body, { 'content-type': contentType })).status, 400, `${contentType} ${body}`)
  }
})

test('withUpload() answers with a 415 for bodies that are not a form with files', async t => {
  const post = await start(t, withUpload({}, echo))

  assert.equal((await post('{}', { 'content-type': 'application/json' })).status, 415)
  assert.equal((await post('a=1', { 'content-type': 'application/x-www-form-urlencoded' })).status, 415)
  assert.equal((await post(Buffer.from('a'))).status, 415)
  assert.equal((await post(rawForm(), { 'content-type': type, 'content-encoding': 'gzip' })).status, 415)
})

test('withUpload() accepts a form of exactly the limit and answers a larger one with a 413', async t => {
  const form = rawForm(['name="a"', '1'])
  const headers = { 'content-type': type }
  const fits = await start(t, withUpload({ limit: form.length }, echo))
  const tooLarge = await start(t, withUpload({ limit: form.length - 1 }, echo))

  assert.equal((await fits(form, headers)).status, 200)
  assert.equal((await tooLarge(form, headers)).status, 413)
})

test('withUpload() counts all files together for the limit, 10 MB by default', async t => {
  const post = await start(t, withUpload({}, () => send(200, '')))
  const half = new File([Buffer.alloc(4_900_000)], 'half')

  assert.equal((await post(makeForm(['a', half], ['b', half]))).status, 200)
  assert.equal((await post(makeForm(['a', half], ['b', half], ['c', half]))).status, 413)
})

test('withUpload() lets the 413 reach users that are still sending', async t => {
  const post = await start(t, withUpload({ limit: 1000 }, echo))

  // Closing the connection too early only goes wrong some of the time, so try it more than once
  for (const size of [2000, 200_000, 20_000_000]) {
    for (let i = 0; i < 5; i++) {
      assert.equal((await post(makeForm(['a', '1'], ['b', new File(['x'.repeat(size)], 'b')]))).status, 413, `${size} bytes`)
    }
  }
})

test('withUpload() stops an upload that never ends', { timeout: 10_000 }, async t => {
  const { server, close } = await listen({ port: 0 }, withUpload({ limit: 1000 }, echo))
  const head = `POST / HTTP/1.1\r\nHost: a\r\nContent-Type: ${type}\r\n`
  // One chunk of a million bytes, in the format for bodies without a length
  const chunk = `f4240\r\n${'x'.repeat(1_000_000)}\r\n`

  t.after(close)

  for (const length of ['Transfer-Encoding: chunked', 'Content-Length: 999999999999']) {
    // A normal client stops sending when it gets an answer, this one does not care
    const socket = net.connect(server.address().port)
    let answer = ''

    function send () {
      while (!socket.destroyed && socket.write(chunk));
    }

    socket.on('error', () => {})
    socket.on('data', data => { answer += data })
    socket.on('drain', send)
    socket.write(`${head}${length}\r\n\r\n`)
    send()
    await new Promise(resolve => socket.on('close', resolve))

    assert.match(answer, /^HTTP\/1\.1 413 /, length)
  }
})

test('withUpload() stays quiet when the user leaves during an upload', async t => {
  const errors = []
  const { url, server, close } = await listen({
    port: 0,
    onError: error => {
      errors.push(error)

      return send(500, '')
    }
  }, withUpload({}, echo))

  t.after(close)

  const req = http.request(url, { method: 'POST', headers: { 'content-type': type } })

  req.on('error', () => {})
  req.write(rawForm(['name="photo"; filename="a"', 'abc']).slice(0, -10))

  const [, res] = await once(server, 'request')
  const closed = once(res, 'close')

  req.destroy()
  await closed
  await new Promise(resolve => setImmediate(resolve))

  assert.deepEqual(errors, [])
})

test('withUpload() is safe with names that every object has', async t => {
  const names = ['__proto__', 'constructor', 'toString']
  const post = await start(t, withUpload({}, ({ body, files }) => json(200, names.map(name => [body[name], files[name]?.length]))))
  const texts = names.map(name => [`name="${name}"`, 'a'])
  const files = names.map(name => [`name="${name}"; filename="a"`, 'a'])
  const headers = { 'content-type': type }

  assert.deepEqual(await (await post(rawForm(...texts, ...files), headers)).json(), names.map(() => ['a', 1]))
  assert.deepEqual(await (await post(rawForm(['name="a"', '']), headers)).json(), names.map(() => [null, null]))
  assert.equal({}.a, undefined)
})

test('withUpload() stays fast for forms that are made to be slow', async t => {
  const post = await start(t, withUpload({ limit: 1_000_000 }, () => send(200, '')))
  const begin = performance.now()

  for (const body of [
    rawForm(...Array.from({ length: 15_000 }, () => ['name="a"', ''])),
    rawForm(['name="a"', '\r\n--'.repeat(240_000)]),
    rawForm(['name="a"', '\r\n--y'.repeat(190_000)]),
    `--x\r\n${'a: b\r\n'.repeat(160_000)}`,
    `--x\r\nContent-Disposition: form-data; name="${'%22'.repeat(300_000)}"\r\n\r\n\r\n--x--`,
    `--x\r\nContent-Disposition: form-data; name="${'\\'.repeat(900_000)}`,
    `--x\r\nContent-Disposition:${' '.repeat(900_000)}`
  ]) {
    await post(body, { 'content-type': type })
  }

  assert.ok(performance.now() - begin < 2000)
})

test('withUpload() works on a route when the whole app has withBody', async t => {
  const post = await start(t, withBody({}, router([POST('/', withUpload({}, echo))])))

  assert.deepEqual(await (await post(makeForm(['a', '1']))).json(), { body: { a: '1' }, files: [] })
  assert.deepEqual(await (await post()).json(), { body: {}, files: [] })
  assert.equal((await post('{}', { 'content-type': 'application/json' })).status, 415)
})

test('withUpload() can be used on the app and a route together', async t => {
  const post = await start(t, withUpload({}, router([POST('/', withUpload({})(echo))])))

  assert.deepEqual((await (await post(makeForm(['a', '1']))).json()).body, { a: '1' })
})

test('withUpload() lets tests pass in their own files', async () => {
  const app = router([POST('/', withUpload({}, echo))])
  const res = await app({ method: 'POST', path: '/', body: {}, files: { a: [new File(['b'], 'c')] } })

  assert.deepEqual(res, json(200, { body: {}, files: [['a', [{ name: 'c', type: '', text: 'b' }]]] }))
})
