import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST, compose, group, json, router, send, withBody, withHeaders, wrap } from '../../lib/index.js'

function home () {
  return send(200, 'home')
}

/**
 * Makes middleware that writes down when it runs
 * @sig makeLogger : (String[], String) -> Middleware
 */
function makeLogger (log, name) {
  return handler => async request => {
    log.push(`${name} in`)

    const response = await handler(request)

    log.push(`${name} out`)

    return response
  }
}

function withUser (handler) {
  return request => handler({ ...request, user: 'jim' })
}

function noStore (handler) {
  return async request => withHeaders({ 'cache-control': 'no-store' }, await handler(request))
}

function refuse () {
  return () => send(401, 'no')
}

test('compose(...middleware) runs in the order it is written', async () => {
  const log = []
  const handler = compose(makeLogger(log, 'a'), makeLogger(log, 'b'), makeLogger(log, 'c'))(home)

  assert.deepEqual(await handler({ method: 'GET', path: '/' }), home())
  assert.deepEqual(log, ['a in', 'b in', 'c in', 'c out', 'b out', 'a out'])
})

test('compose() passes on what was added, and stops when one answers early', async () => {
  const log = []
  const greet = compose(withUser, withBody({}))(({ user, body }) => json(200, { user, body }))
  const refused = compose(refuse, makeLogger(log, 'never'))(home)

  assert.deepEqual(await greet({ method: 'POST', path: '/', body: 1 }), json(200, { user: 'jim', body: 1 }))
  assert.equal((await refused({ method: 'GET', path: '/' })).status, 401)
  assert.deepEqual(log, [])
})

test('compose() gives back middleware that can be used again', async () => {
  const log = []
  const both = compose(makeLogger(log, 'a'), makeLogger(log, 'b'))

  await compose(both, makeLogger(log, 'c'))(home)({})
  assert.deepEqual(log.slice(0, 3), ['a in', 'b in', 'c in'])
  assert.equal(compose()(home), home)
})

test('wrap(middleware, routes) wraps every route, also in groups', async () => {
  const log = []
  const app = router([
    GET('/open', home),
    wrap(makeLogger(log, 'a'), [
      GET('/', home),
      group('/users', [GET('/:id', ({ params }) => json(200, params)), [POST('/', home)]])
    ])
  ])

  for (const [method, path] of [['GET', '/'], ['GET', '/users/1'], ['POST', '/users'], ['HEAD', '/']]) {
    assert.equal((await app({ method, path })).status, 200)
    assert.equal(log.splice(0).length, 2, `${method} ${path}`)
  }

  assert.deepEqual(await app({ method: 'GET', path: '/users/1' }), json(200, { id: '1' }))
  log.length = 0
  await app({ method: 'GET', path: '/open' })
  assert.deepEqual(log, [])
})

test('wrap() can be nested, used in a group, and is curried', async () => {
  const app = router([group('/a', [wrap(withUser)([wrap(noStore, [GET('/', ({ user }) => send(200, user))])])])])

  assert.deepEqual(await app({ method: 'GET', path: '/a' }), withHeaders({ 'cache-control': 'no-store' }, send(200, 'jim')))
})

test('wrap() leaves the original routes alone', () => {
  const routes = [GET('/', home)]

  assert.notEqual(wrap(withUser, routes)[0].handler, home)
  assert.equal(routes[0].handler, home)
  assert.deepEqual(wrap(withUser, []), [])
})
