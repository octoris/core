import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST, json, listen, router, send, serveStatic, withBody } from 'octoris'

/**
 * Turns the answers Octoris gives by itself into json, like an app would
 * @sig withJsonErrors : Handler -> Handler
 */
function withJsonErrors (handler) {
  return async request => {
    const response = await handler(request)

    return response.reason
      ? { ...json(response.status, { error: response.reason }), headers: { ...response.headers, 'content-type': 'application/json' } }
      : response
  }
}

const app = router([
  GET('/', () => send(404, 'from a handler')),
  GET('/files/*', serveStatic({ root: 'lib' })),
  POST('/', withBody({ limit: 5 }, () => json(201, 1)))
])

test('answers from Octoris have a reason, answers from handlers do not', async () => {
  for (const [method, path, status] of [['GET', '/nope', 404], ['PUT', '/', 405], ['GET', '/%', 400], ['GET', '/files/nope', 404]]) {
    const response = await app({ method, path })

    assert.equal(response.status, status)
    assert.equal(response.reason, response.body)
  }

  assert.equal((await app({ method: 'GET', path: '/' })).reason, undefined)
})

test('middleware can turn a reason into json', async t => {
  const { url, close } = await listen({ port: 0 }, withJsonErrors(app))

  t.after(() => close())

  async function ask (method, type, body) {
    const res = await fetch(url, { method, body, headers: { 'content-type': type } })

    assert.equal(res.headers.get('content-type'), 'application/json')

    return [res.status, (await res.json()).error, res.headers.get('allow')]
  }

  assert.deepEqual(await ask('PUT', 'text/plain'), [405, 'PUT is not allowed here', 'GET, HEAD, POST'])
  assert.deepEqual(await ask('POST', 'application/json', '{'), [400, 'The body could not be read', null])
  assert.deepEqual(await ask('POST', 'application/json', '"too long"'), [413, 'The body can not be larger than 5 bytes', null])
  assert.deepEqual(await ask('POST', 'text/xml', '<a>'), [415, 'The content type of the body is not supported', null])
})
