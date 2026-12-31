import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import net from 'node:net'
import { text } from 'node:stream/consumers'
import { GET, POST, json, listen, pickText, router, send, withBody } from 'octoris'

function echo ({ body }) {
  return json(200, { type: typeof body, body })
}

// Starts a server for a handler and gives back a function that posts to it
async function start (t, handler, options) {
  const { url, close } = await listen({ port: 0, ...options }, handler)

  t.after(close)

  return (body, type, headers = {}) => fetch(url, {
    method: 'POST',
    body,
    headers: { ...(type && { 'content-type': type }), ...headers }
  })
}

test('withBody() reads json', async t => {
  const post = await start(t, withBody({}, echo))

  for (const type of ['application/json', 'Application/JSON; charset=UTF-8', 'application/vnd.api+json']) {
    assert.deepEqual(await (await post('{"name":"é🎉"}', type)).json(), { type: 'object', body: { name: 'é🎉' } })
  }
})

test('withBody() reads forms without losing fields', async t => {
  const post = await start(t, withBody({}, echo))
  const res = await post('a=1&a=2&b=c+d%21', 'application/x-www-form-urlencoded')

  assert.deepEqual((await res.json()).body, { a: ['1', '2'], b: 'c d!' })

  const many = Array.from({ length: 1500 }, (_, i) => `f${i}=x`).join('&')
  const { body } = await (await post(many, 'application/x-www-form-urlencoded')).json()

  assert.equal(Object.keys(body).length, 1500)
})

test('withBody() reads plain text', async t => {
  const post = await start(t, withBody({}, echo))

  assert.deepEqual(await (await post('hello', 'text/plain')).json(), { type: 'string', body: 'hello' })
})

test('withBody() gives undefined when nothing was sent', async t => {
  const post = await start(t, withBody({}, echo))

  assert.deepEqual(await (await post()).json(), { type: 'undefined' })
})

test('withBody() gives undefined for requests that never have a body', async t => {
  const { url, close } = await listen({ port: 0 }, withBody({}, echo))

  t.after(close)

  assert.deepEqual(await (await fetch(url)).json(), { type: 'undefined' })
})

test('withBody() answers with a 400 when the body is broken', async t => {
  const post = await start(t, withBody({}, echo))

  assert.equal((await post('{"a":', 'application/json')).status, 400)
  assert.equal((await post(Buffer.from([0x22, 0xff, 0x22]), 'application/json')).status, 400)
})

test('withBody() answers with a 415 for bodies it can not read', async t => {
  const post = await start(t, withBody({}, echo))

  assert.equal((await post('<a/>', 'application/xml')).status, 415)
  assert.equal((await post(Buffer.from('a'))).status, 415)
  assert.equal((await post('a', 'text/plain; charset=utf-16')).status, 415)
  assert.equal((await post('{}', 'application/json', { 'content-encoding': 'gzip' })).status, 415)
})

test('withBody() accepts a body of exactly the limit and answers a larger one with a 413', async t => {
  const post = await start(t, withBody({ limit: 5 }, echo))

  assert.equal((await post('12345', 'text/plain')).status, 200)
  assert.equal((await post('123456', 'text/plain')).status, 413)
})

test('withBody() lets the 413 reach users that are still sending', async t => {
  const post = await start(t, withBody({ limit: 1000 }, echo))

  // Closing the connection too early only goes wrong some of the time, so try it more than once
  for (const size of [2000, 200_000, 20_000_000]) {
    for (let i = 0; i < 5; i++) {
      assert.equal((await post('x'.repeat(size), 'text/plain')).status, 413, `${size} bytes`)
    }
  }
})

test('withBody() stops an upload that never ends', { timeout: 10_000 }, async t => {
  const { server, close } = await listen({ port: 0 }, withBody({ limit: 1000 }, echo))
  const head = 'POST / HTTP/1.1\r\nHost: a\r\nContent-Type: text/plain\r\n'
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

test('withBody() does not wait forever for the rest of a body that is too large', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })

  const { url, close } = await listen({ port: 0 }, withBody({ limit: 5 }, echo))

  t.after(close)

  const req = http.request(url, { method: 'POST', headers: { 'content-type': 'text/plain', 'content-length': 100 } })

  req.on('error', () => {})
  req.write('123456')

  const closed = once(req, 'close')
  const [res] = await once(req, 'response')

  assert.equal(res.statusCode, 413)
  res.on('error', () => {})
  res.resume()
  t.mock.timers.tick(29_000)
  assert.equal(req.socket.destroyed, false)
  t.mock.timers.tick(1000)
  await closed
})

test('withBody() does not keep the process open after a body that is too large', async () => {
  const { url, close } = await listen({ port: 0 }, withBody({ limit: 5 }, echo))
  const req = http.request(url, { method: 'POST', headers: { 'content-type': 'text/plain', 'content-length': 100 } })

  req.on('error', () => {})
  req.write('123456')

  const [res] = await once(req, 'response')

  res.on('error', () => {})
  res.resume()
  await close()

  assert.ok(!process.getActiveResourcesInfo().includes('Timeout'))
})

test('withBody() leaves multipart requests for other middleware', async t => {
  const post = await start(t, withBody({}, request => send(200, String('body' in request))))
  const form = new FormData()

  form.set('a', '1')

  assert.equal(await (await post(form)).text(), 'false')
})

test('withBody() can be used on the app and a route together', async t => {
  const app = router([GET('/', echo), POST('/', withBody({}, echo))])
  const post = await start(t, withBody({}, app))

  assert.deepEqual((await (await post('[1]', 'application/json')).json()).body, [1])
})

test('withBody() stays quiet when the user leaves during an upload', async t => {
  const errors = []
  const { url, server, close } = await listen({
    port: 0,
    onError: error => {
      errors.push(error)

      return send(500, '')
    }
  }, withBody({}, echo))

  t.after(close)

  const req = http.request(url, { method: 'POST', headers: { 'content-type': 'text/plain' } })

  req.on('error', () => {})
  req.write('start')

  const [, res] = await once(server, 'request')
  const closed = once(res, 'close')

  req.destroy()
  await closed
  await new Promise(resolve => setImmediate(resolve))

  assert.deepEqual(errors, [])
})

test('withBody() still answers when something else already read the body', async t => {
  function readFirst (handler) {
    return async request => {
      await text(request.raw)

      return handler(request)
    }
  }

  const post = await start(t, readFirst(withBody({}, echo)))

  assert.equal((await post('{}', 'application/json')).status, 400)
})

test('withBody() reads bodies that arrive in many parts', async t => {
  const post = await start(t, withBody({}, echo))
  const long = 'é'.repeat(300_000)

  assert.equal((await (await post(long, 'text/plain')).json()).body, long)
})

test('withBody() can keep the bytes that were sent', async t => {
  const post = await start(t, withBody({ keepBytes: true }, ({ body, bytes }) => json(200, { body, sent: bytes.toString('latin1') })))

  // The spaces and the double key are gone after parsing, but a signature needs them
  assert.deepEqual(await (await post('{ "a":1,  "a": 2 }', 'application/json')).json(), { body: { a: 2 }, sent: '{ "a":1,  "a": 2 }' })
  assert.deepEqual(await (await post('b=%41', 'application/x-www-form-urlencoded')).json(), { body: { b: 'A' }, sent: 'b=%41' })
  assert.deepEqual(await (await post()).json(), { sent: '' })
  assert.equal((await post('{', 'application/json')).status, 400)
})

test('withBody() only keeps the bytes when asked to', async t => {
  const post = await start(t, withBody({}, request => json(200, 'bytes' in request)))

  assert.equal(await (await post('{}', 'application/json')).json(), false)
  assert.equal(await (await post()).json(), false)
})

test('withBody() explains when the bytes are already gone', async t => {
  const errors = []
  const inner = withBody({ keepBytes: true }, ({ bytes }) => send(200, bytes))

  function onError (error) {
    errors.push(error)

    return send(500, '')
  }

  const lost = await start(t, withBody({}, inner), { onError })
  const kept = await start(t, withBody({ keepBytes: true }, inner))

  assert.equal((await lost('{}', 'application/json')).status, 500)
  assert.equal(errors[0].code, 'OCTORIS_INVALID_OPTIONS')
  assert.match(errors[0].message, /POST \/ was already read by another withBody/)
  assert.equal(await (await kept('{ }', 'application/json')).text(), '{ }')
  assert.equal((await inner({ method: 'POST', path: '/', body: {}, bytes: Buffer.from('{}') })).status, 200)
})

test('withBody() lets tests pass in their own body', async () => {
  const app = withBody({}, router([POST('/', echo)]))

  assert.deepEqual(await app({ method: 'POST', path: '/', body: { a: 1 } }), json(200, { type: 'object', body: { a: 1 } }))
})

test('withBody() is curried and throws early when used wrong', () => {
  assert.equal(typeof withBody({ limit: 10 })(echo), 'function')
  assert.throws(() => withBody({ limit: '1mb' }, echo), { name: 'TypeError', message: /whole number of bytes/ })
  assert.throws(() => withBody(echo)({}), { name: 'TypeError', message: /options come first/ })
})

test('pickText() always gives strings, whatever a user sends', () => {
  const names = ['title', 'text']

  assert.deepEqual(pickText(names, { title: ' a ', text: 'b', admin: 'yes' }), { title: ' a ', text: 'b' })

  for (const data of [undefined, null, 'title', 1, [], {}, { title: ['a', 'b'], text: { a: 1 } }, { title: null, text: 1 }]) {
    assert.deepEqual(pickText(names)(data), { title: '', text: '' })
  }

  assert.deepEqual(pickText(['toString', 'constructor'], {}), { toString: '', constructor: '' })
})
