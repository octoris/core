import { test } from 'node:test'
import assert from 'node:assert/strict'
import { router } from '../lib/app.js'
import { json, withHeaders } from '../lib/responses.js'
import { GET, POST, group } from '../lib/routes.js'

const app = router([
  ...group('/users', [
    GET('/', () => json(200, ['a'])),
    GET('/:id', async ({ params }) => json(200, params))
  ]),
  POST('/echo', request => json(200, request.user ?? null))
])

test('router(routes) sends a request to the matching handler', async () => {
  assert.deepEqual(await app({ method: 'GET', path: '/users' }), json(200, ['a']))
  assert.deepEqual(await app({ method: 'GET', path: '/users/1' }), json(200, { id: '1' }))
})

test('router() keeps what middleware added to the request', async () => {
  assert.deepEqual(await app({ method: 'POST', path: '/echo', user: 'jim' }), json(200, 'jim'))
})

test('router() answers with a 404 when there is no route', async () => {
  const { status, body, headers } = await app({ method: 'GET', path: '/nope/<b>' })

  assert.equal(status, 404)
  assert.equal(body, 'Unable to find /nope/<b>')
  assert.match(headers['content-type'], /^text\/plain/)
})

test('router() answers with a 405 and the allowed methods', async () => {
  const { status, headers } = await app({ method: 'DELETE', path: '/users/1' })

  assert.equal(status, 405)
  assert.equal(headers.allow, 'GET, HEAD')
})

test('router() answers with a 400 when the path is broken', async () => {
  assert.equal((await app({ method: 'GET', path: '/%zz' })).status, 400)
})

test('router() makes a handler that middleware can wrap', async () => {
  function poweredBy (handler) {
    return async request => withHeaders({ 'X-Powered-By': 'octoris' }, await handler(request))
  }

  const { status, headers } = await poweredBy(app)({ method: 'GET', path: '/nope' })

  assert.equal(status, 404)
  assert.equal(headers['x-powered-by'], 'octoris')
})
