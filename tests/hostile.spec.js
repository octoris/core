import { after, before, beforeEach, afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { text } from 'node:stream/consumers'
import { setTimeout } from 'node:timers/promises'
import { GET, POST, json, listen, redirect, router, send, withBody, withHeaders } from 'octoris'

/**
 * Attacks a running server. An error nobody catches fails the test it happened in, and
 * after every test the server has to answer a normal request.
 */

let server, port, secretCalls

const app = router([
  GET('/', () => send(200, 'ok')),
  GET('/secret', () => {
    secretCalls++

    return send(200, 'secret')
  }),
  GET('/users/:id', async request => {
    // Gives other requests a chance to get in between
    await setTimeout(5)

    return json(200, { params: request.params, query: request.query })
  }),
  GET('/header', ({ query }) => withHeaders({ 'x-name': query.name }, send(200, 'ok'))),
  GET('/go', ({ query }) => redirect(302, query.to)),
  GET('/throw', ({ query }) => {
    throw { error: new Error('db password is hunter2'), nothing: undefined, null: null, text: 'hunter2' }[query.what]
  }),
  GET('/return', ({ query }) => ({
    nothing: undefined,
    null: null,
    text: 'ok',
    list: [],
    empty: {},
    status: { status: 9999, headers: {}, body: '' },
    body: { status: 200, headers: {}, body: { a: 1 } },
    function: send(200)
  })[query.what]),
  POST('/', withBody({ limit: 100_000 }, ({ body }) => json(200, body)))
])

// Gives the same random numbers every time, so that a failing test can be repeated
function makeRandom (seed) {
  let state = seed

  return max => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff

    return Math.floor(state / 0x80000000 * max)
  }
}

// Sends bytes as they are, and gives back everything the server answered
async function attack (data) {
  const socket = net.connect(port)

  socket.on('error', () => {})
  socket.setTimeout(3000, () => socket.destroy(new Error('The server did not answer')))
  socket.end(data)

  try {
    return await text(socket)
  } catch (error) {
    // Cutting the connection is a fine answer to an attack, leaving it open is not
    assert.equal(error.code, 'ECONNRESET', error.message)

    return ''
  }
}

function post (body, type = 'application/json') {
  return fetch(server.url, { method: 'POST', headers: { 'content-type': type }, body })
}

before(async () => {
  server = await listen({ port: 0 }, app)
  port = server.server.address().port
})

after(() => server.close())

beforeEach(t => {
  secretCalls = 0
  t.mock.method(console, 'error', () => {})
})

afterEach(async () => {
  const res = await fetch(server.url)

  assert.equal(await res.text(), 'ok', 'The server stopped working')
  assert.equal({}.polluted, undefined, 'Every object was polluted')
})

test('survives random garbage', async () => {
  const random = makeRandom(1234)
  const starts = [
    '', 'GET /', 'GET /%', 'GET /users/', 'GET / HTTP/1.1\r\nHost: a\r\n',
    'POST / HTTP/1.1\r\nHost: a\r\nContent-Type: application/json\r\nContent-Length: 50\r\n\r\n',
    'POST / HTTP/1.1\r\nHost: a\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n'
  ]

  for (let round = 0; round < 20; round++) {
    await Promise.all(Array.from({ length: 50 }, () => {
      const garbage = Buffer.from(Array.from({ length: random(200) }, () => random(256)))

      return attack(Buffer.concat([Buffer.from(starts[random(starts.length)]), garbage]))
    }))
  }
})

test('does not let one request hide another', async () => {
  const hidden = 'GET /secret HTTP/1.1\r\nHost: a\r\n\r\n'

  for (const headers of [
    `Content-Length: ${hidden.length + 5}\r\nTransfer-Encoding: chunked`,
    `Transfer-Encoding: chunked\r\nContent-Length: ${hidden.length + 5}`,
    `Content-Length: 0\r\nContent-Length: ${hidden.length + 5}`,
    'Content-Length: 0, 5',
    'Content-Length: +5',
    'Content-Length: -1',
    'Transfer-Encoding: xchunked',
    'Transfer-Encoding: chunked, identity',
    'Transfer-Encoding : chunked',
    'Transfer-Encoding:\x0bchunked'
  ]) {
    const answer = await attack(`POST / HTTP/1.1\r\nHost: a\r\nContent-Type: text/plain\r\n${headers}\r\n\r\n0\r\n\r\n${hidden}`)

    assert.match(answer, /^HTTP\/1\.1 400 /, headers)
    assert.equal(secretCalls, 0, headers)
  }
})

test('does not let users add headers to a response', async () => {
  const evil = encodeURIComponent('a\r\nset-cookie: evil=1\r\n\r\n<script>')
  const header = await fetch(`${server.url}/header?name=${evil}`)
  const location = await fetch(`${server.url}/go?to=${evil}`, { redirect: 'manual' })

  assert.equal(header.status, 500)
  assert.equal(header.headers.get('set-cookie'), null)
  assert.equal(location.headers.get('set-cookie'), null)
  assert.match(location.headers.get('location'), /^a%0D%0Aset-cookie/)
})

test('does not let users change the prototype of objects', async () => {
  for (const [body, type] of [
    ['{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}', 'application/json'],
    ['__proto__[polluted]=true&__proto__.polluted=true&constructor[prototype][polluted]=true', 'application/x-www-form-urlencoded']
  ]) {
    assert.equal((await post(body, type)).status, 200)
  }

  const res = await fetch(`${server.url}/users/__proto__?__proto__[polluted]=true&__proto__=polluted&toString=x`)

  assert.equal((await res.json()).params.id, '__proto__')

  for (const path of ['__proto__', 'constructor', 'toString', 'users/1/__proto__', 'hasOwnProperty']) {
    assert.equal((await fetch(`${server.url}/${path}`)).status, 404, path)
  }
})

test('does not run code a user put in the url', async () => {
  const answer = await attack('GET /<script>alert(1)</script> HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n')

  assert.match(answer, /^HTTP\/1\.1 404 /)
  assert.match(answer, /content-type: text\/plain/i)
})

test('does not show users what went wrong inside of a handler', async () => {
  for (const what of ['error', 'nothing', 'null', 'text']) {
    const res = await fetch(`${server.url}/throw?what=${what}`)

    assert.equal(res.status, 500, what)
    assert.equal(await res.text(), 'Something borked Jim!', what)
  }
})

test('answers when a handler returns nonsense', async () => {
  for (const what of ['nothing', 'null', 'text', 'list', 'empty', 'status', 'body', 'function']) {
    assert.equal((await fetch(`${server.url}/return?what=${what}`)).status, 500, what)
  }
})

test('refuses requests with too many or too large headers', async () => {
  for (const headers of [
    `X-Large: ${'a'.repeat(100_000)}`,
    Array.from({ length: 10_000 }, (_, i) => `X-${i}: a`).join('\r\n')
  ]) {
    const answer = await attack(`GET / HTTP/1.1\r\nHost: a\r\n${headers}\r\n\r\n`)

    assert.match(answer, /^(HTTP\/1\.1 431 |$)/)
  }

  assert.match(await attack(`GET /${'a/'.repeat(50_000)} HTTP/1.1\r\nHost: a\r\n\r\n`), /^(HTTP\/1\.1 431 |$)/)
})

test('stays fast for input that is made to be slow', async () => {
  const start = performance.now()
  const long = 15_000

  await Promise.all([
    post(`${'['.repeat(45_000)}${']'.repeat(45_000)}`),
    post('a='.repeat(40_000), 'application/x-www-form-urlencoded'),
    post('&'.repeat(90_000), 'application/x-www-form-urlencoded'),
    post('%'.repeat(90_000), 'application/x-www-form-urlencoded'),
    post('{}', `application/json${'; '.repeat(long / 2)}`),
    post('{}', `application/json;${' '.repeat(long)}charset="`),
    fetch(`${server.url}/${'%25'.repeat(long / 3)}`),
    fetch(`${server.url}/${'/'.repeat(long)}`),
    fetch(`${server.url}/?${'a[]=&'.repeat(long / 5)}`),
    fetch(`${server.url}/go?to=${'%25'.repeat(long / 3)}`, { redirect: 'manual' })
  ])

  // Usually takes around 0.05 seconds, this leaves plenty of room for a busy computer
  assert.ok(performance.now() - start < 2000)
})

test('never mixes up requests that run at the same time', async () => {
  await Promise.all(Array.from({ length: 500 }, async (_, i) => {
    const res = await fetch(`${server.url}/users/${i}?n=${i}`)

    assert.deepEqual(await res.json(), { params: { id: String(i) }, query: { n: String(i) } })
  }))
})
