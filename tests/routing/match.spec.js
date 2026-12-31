import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DELETE, GET, HEAD, POST, group } from '../../lib/routing/routes.js'
import { buildTree, match } from '../../lib/routing/tree.js'

// Each handler gives back its own name, so a test can tell which route was picked
function to (name) {
  return () => name
}

function check (tree, method, path) {
  const { type, handler, params } = match(tree, method, path)

  return type === 'found' ? [handler(), params] : type
}

test('match() finds the root, static and param routes', () => {
  const tree = buildTree([
    GET('/', to('home')),
    ...group('/users', [
      GET('/', to('list')),
      GET('/:id', to('one')),
      GET('/:id/posts/:post', to('post'))
    ])
  ])

  assert.deepEqual(check(tree, 'GET', '/'), ['home', {}])
  assert.deepEqual(check(tree, 'GET', '/users'), ['list', {}])
  assert.deepEqual(check(tree, 'GET', '/users/1'), ['one', { id: '1' }])
  assert.deepEqual(check(tree, 'GET', '/users/1/posts/2'), ['post', { id: '1', post: '2' }])
  assert.equal(check(tree, 'GET', '/users/1/posts'), 'notFound')
  assert.equal(check(tree, 'GET', '/nope'), 'notFound')
})

test('match() prefers exact, then params, then wildcards in any definition order', () => {
  const routes = [
    GET('/users/me', to('exact')),
    GET('/users/:id', to('param')),
    GET('/*', to('wildcard'))
  ]

  for (const list of [routes, routes.toReversed()]) {
    const tree = buildTree(list)

    assert.deepEqual(check(tree, 'GET', '/users/me'), ['exact', {}])
    assert.deepEqual(check(tree, 'GET', '/users/1'), ['param', { id: '1' }])
    assert.deepEqual(check(tree, 'GET', '/a/b'), ['wildcard', { '*': 'a/b' }])
  }
})

test('match() backs up when an exact segment leads nowhere', () => {
  const tree = buildTree([
    GET('/users/me/settings', to('settings')),
    GET('/users/:id/posts', to('posts')),
    GET('/users/*', to('rest'))
  ])

  assert.deepEqual(check(tree, 'GET', '/users/me/posts'), ['posts', { id: 'me' }])
  assert.deepEqual(check(tree, 'GET', '/users/me/other'), ['rest', { '*': 'me/other' }])
})

test('match() lets routes use different names for the same param', () => {
  const tree = buildTree([GET('/users/:id', to('one')), GET('/users/:user/posts', to('posts'))])

  assert.deepEqual(check(tree, 'GET', '/users/1'), ['one', { id: '1' }])
  assert.deepEqual(check(tree, 'GET', '/users/1/posts'), ['posts', { user: '1' }])
})

test('match() treats a trailing slash as the same route', () => {
  const tree = buildTree([GET('/users', to('list')), GET('/posts/', to('posts'))])

  assert.deepEqual(check(tree, 'GET', '/users/'), ['list', {}])
  assert.deepEqual(check(tree, 'GET', '/posts'), ['posts', {}])
})

test('match() wildcards also match when nothing is left', () => {
  const tree = buildTree([GET('/files/*', to('files'))])

  assert.deepEqual(check(tree, 'GET', '/files'), ['files', { '*': '' }])
  assert.deepEqual(check(tree, 'GET', '/files/a/b.txt'), ['files', { '*': 'a/b.txt' }])
})

test('match() does not match empty params', () => {
  assert.equal(check(buildTree([GET('/users/:id/posts', to('posts'))]), 'GET', '/users//posts'), 'notFound')
})

test('match() decodes segments, and an encoded slash stays inside its param', () => {
  const tree = buildTree([GET('/café/:name', to('cafe'))])

  assert.deepEqual(check(tree, 'GET', '/caf%C3%A9/a%2Fb%20c'), ['cafe', { name: 'a/b c' }])
  assert.equal(check(tree, 'GET', '/%zz'), 'badPath')
})

test('match() lists the allowed methods when only the method is wrong', () => {
  const tree = buildTree([GET('/users/me', to('me')), DELETE('/users/:id', to('remove'))])

  assert.deepEqual(match(tree, 'PUT', '/users/me'), { type: 'wrongMethod', allow: ['DELETE', 'GET', 'HEAD'] })
  assert.deepEqual(match(tree, 'GET', '/users/1'), { type: 'wrongMethod', allow: ['DELETE'] })
  assert.deepEqual(check(tree, 'DELETE', '/users/me'), ['remove', { id: 'me' }])
})

test('match() answers HEAD with GET, unless there is a HEAD route', () => {
  const tree = buildTree([GET('/a', to('get')), GET('/b', to('get')), HEAD('/b', to('head'))])

  assert.deepEqual(check(tree, 'HEAD', '/a'), ['get', {}])
  assert.deepEqual(check(tree, 'HEAD', '/b'), ['head', {}])
})

function conflict (...routes) {
  return () => buildTree(routes)
}

test('buildTree() throws on routes that conflict', () => {
  assert.throws(conflict(GET('/a', to('')), GET('/a/', to(''))), /GET \/a\/ and GET \/a match the same requests/)
  assert.throws(conflict(GET('/:id', to('')), GET('/:name', to(''))), /same requests/)
  assert.throws(conflict(GET('/*', to('')), GET('/*', to(''))), /same requests/)
  assert.doesNotThrow(conflict(GET('/a', to('')), POST('/a', to(''))))
})

test('buildTree() throws on paths that can not work', () => {
  assert.throws(() => buildTree([GET('/*/a', to(''))]), /has to come last/)
  assert.throws(() => buildTree([GET('/:', to(''))]), /without a name/)
  assert.throws(() => buildTree([GET('/:id/:id', to(''))]), /same param name/)
})
