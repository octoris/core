import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import net from 'node:net'
import { Readable } from 'node:stream'
import { text } from 'node:stream/consumers'
import { setTimeout } from 'node:timers/promises'
import { GET, listen, router, send } from 'octoris'

async function * endless () {
  while (true) {
    yield 'more'
    await setTimeout(5)
  }
}

const app = router([
  GET('/', () => send(200, 'ok')),
  GET('/slow', async () => {
    await setTimeout(100)

    return send(200, 'finished')
  }),
  GET('/endless', () => send(200, Readable.from(endless())))
])

async function start () {
  const running = await listen({ port: 0 }, app)

  return { ...running, port: running.server.address().port }
}

function get (port, path, agent) {
  return once(http.get({ port, path, agent }), 'response').then(([res]) => res)
}

// Fails instead of waiting when the server does not close in time
function closesWithin (time, closing) {
  return Promise.race([closing, setTimeout(time, null, { ref: false }).then(() => assert.fail(`Not closed in ${time} ms`))])
}

test('close() lets running requests finish and then stops right away', async t => {
  const { port, server, close } = await start()
  const agent = new http.Agent({ keepAlive: true })

  t.after(() => agent.destroy())

  const response = get(port, '/slow', agent)

  await once(server, 'request')

  const closing = close()
  const res = await response

  assert.equal(await text(res), 'finished')
  assert.equal(res.headers.connection, 'close')
  await closesWithin(1000, closing)
  await assert.rejects(get(port, '/'), { code: 'ECONNREFUSED' })
})

test('close() does not wait for connections without a request', async t => {
  const { port, server, close } = await start()
  const agent = new http.Agent({ keepAlive: true })

  t.after(() => agent.destroy())
  await text(await get(port, '/', agent))

  for (const data of ['', 'GET / HTTP/1.1\r\nHos']) {
    const socket = net.connect(port)

    socket.on('error', () => {})
    await once(server, 'connection')
    socket.write(data)
  }

  await closesWithin(1000, close())
})

test('close() answers every request that was sent over one connection', async () => {
  const { port, server, close } = await start()
  const socket = net.connect(port)

  // Both requests arrive at once, so waiting for the first one is enough
  socket.write('GET /slow HTTP/1.1\r\nHost: a\r\n\r\n'.repeat(2))
  await once(server, 'request')

  const closing = close()

  assert.equal((await text(socket)).match(/finished/g).length, 2)
  await closesWithin(1000, closing)
})

test('close() cuts off requests that never finish after the timeout', async () => {
  const { port, close } = await start()
  const res = await get(port, '/endless')

  await Promise.all([
    assert.rejects(text(res)),
    closesWithin(1000, close({ timeout: 50 }))
  ])
})

test('close() can be called more than once', async () => {
  const { close } = await start()

  await closesWithin(1000, Promise.all([close(), close()]))
})
