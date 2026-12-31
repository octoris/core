import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as routes from '../../lib/routing/routes.js'

const { group, ...methods } = routes
const { GET, POST } = methods

function handler () {}

for (const [name, method] of Object.entries(methods)) {
  test(`${name}(path, handler) describes a route as plain data`, () => {
    assert.deepEqual(method('/users/:id', handler), { method: name, path: '/users/:id', handler })
  })
}

test('routes throw early when the path is not valid', () => {
  assert.throws(() => GET('users', handler), { name: 'TypeError', message: /starts with "\/" for GET/ })
  assert.throws(() => GET(undefined, handler), { name: 'TypeError', message: /starts with "\/" for GET/ })
})

test('routes throw early when the handler is not a function', () => {
  assert.throws(() => GET('/users'), { name: 'TypeError', message: /handle GET \/users/ })
})

test('group(prefix, routes) prefixes every route', () => {
  assert.deepEqual(group('/users', [GET('/', handler), POST('/:id', handler)]), [
    { method: 'GET', path: '/users', handler },
    { method: 'POST', path: '/users/:id', handler }
  ])
})

test('group() handles root and trailing slash prefixes', () => {
  assert.deepEqual(group('/', [GET('/', handler), GET('/a', handler)]).map(r => r.path), ['/', '/a'])
  assert.deepEqual(group('/users/', [GET('/', handler), GET('/a', handler)]).map(r => r.path), ['/users', '/users/a'])
})

test('group() can be nested', () => {
  const users = group('/users', [GET('/:id', handler)])

  assert.deepEqual(group('/api', users).map(r => r.path), ['/api/users/:id'])
})

test('group() does not change the original routes', () => {
  const original = GET('/a', handler)

  group('/users', [original])

  assert.equal(original.path, '/a')
})

test('group() throws early when the prefix is not valid', () => {
  assert.throws(() => group('users', []), { name: 'TypeError', message: /for group/ })
})
