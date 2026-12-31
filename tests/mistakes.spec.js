import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { GET, compose, group, json, listen, pickText, redirect, router, send, serveStatic, toListener, withBody, withHeaders, withUpload, wrap } from '../lib/index.js'

function home () {
  return send(200, 'home')
}

/**
 * Every mistake has to say what is wrong, and show an example
 * @sig explains : (() -> a, RegExp...) -> undefined
 */
function explains (fn, ...patterns) {
  assert.throws(fn, error => {
    assert.equal(error.name, 'TypeError')
    assert.match(error.code, /^OCTORIS_[A-Z_]+$/)
    assert.match(error.message, /\n\nTry something like this:\n\n {4}\S/)
    patterns.forEach(pattern => assert.match(error.message, pattern))

    return true
  })
}

test('mistakes have a code that is explained in the guide', () => {
  const lib = new URL('../lib/', import.meta.url)
  const files = readdirSync(lib, { recursive: true }).filter(file => file.endsWith('.js'))
  const source = files.map(file => readFileSync(new URL(file, lib), 'utf8')).join('')
  const guide = readFileSync(new URL('../guides/07-errors-and-shutting-down.md', import.meta.url), 'utf8')
  const inSource = source.matchAll(/code: '(OCTORIS_\w+)'/g).map(([, code]) => code)
  const inGuide = guide.matchAll(/^\| `(OCTORIS_\w+)`/gm).map(([, code]) => code)

  assert.deepEqual([...inGuide].sort(), [...new Set(inSource)].sort())
  assert.throws(() => send(99, ''), { code: 'OCTORIS_INVALID_STATUS' })
  assert.throws(() => router([GET('/a', home), GET('/a', home)]), { code: 'OCTORIS_ROUTE_CONFLICT' })
})

test('groups work with and without spreading them, at any depth', async () => {
  const users = group('/users', [GET('/', home), group('/:id', [GET('/posts', home)])])

  for (const app of [router([GET('/', home), users]), router([GET('/', home), ...users]), router([[[GET('/', home)], users]])]) {
    for (const path of ['/', '/users', '/users/1/posts']) {
      assert.deepEqual(await app({ method: 'GET', path }), home(), path)
    }
  }
})

test('an empty list leaves a route out', async () => {
  const { status } = await router([GET('/', home), []])({ method: 'GET', path: '/debug' })

  assert.equal(status, 404)
})

test('router() and group() explain what is wrong with a list', () => {
  explains(() => router(), /list of routes for router, but I got undefined/)
  explains(() => router(GET('/a', home)), /I got the route GET \/a/, /Hint: Put \[ and \]/)
  explains(() => router([GET('/a', home), undefined]), /item 2 is undefined/)
  explains(() => router([false]), /item 1 is false/, /Hint: To leave a route out/)
  explains(() => router([home]), /item 1 is a function/)
  explains(() => group('/a', GET('/b', home)), /list of routes for group/)
  explains(() => group('/a', [null]), /item 1 is null/)
})

test('router() explains what is wrong with its options', () => {
  explains(() => router([], home), /options for router, but I got a function/, /\{ notFound: handler \}/)
  explains(() => router([], null), /options for router, but I got null/)
  explains(() => router([], { notFound: 'nope' }), /handler for notFound, but I got the string "nope"/)
  explains(() => router([], { notFound: home() }), /handler for notFound/, /already called/)
})

test('compose() and wrap() explain what is wrong with middleware', () => {
  function withLogging (handler) {
    return request => handler(request)
  }

  explains(() => compose(withLogging, undefined), /middleware for compose, but I got undefined/, /Hint: Is the middleware imported/)
  explains(() => compose([withLogging]), /Hint: Leave out the \[ and \]/)
  explains(() => compose(withLogging)(), /handler for the middleware made by compose, but I got undefined/)
  explains(() => compose(home)(home), /middleware home in compose has to give back a handler/, /Did a handler end up in here/)
  explains(() => wrap(async () => home, [GET('/', home)]), /gave back a promise/, /Only the function inside/)
  explains(() => wrap([GET('/', home)], withLogging), /middleware for wrap, but I got/, /The middleware comes first/)
  explains(() => wrap(withLogging, GET('/', home)), /list of routes for wrap/, / {4}wrap\(requireUser/, /Put \[ and \]/)
})

test('routes explain paths that could never match', () => {
  explains(() => GET('users', home), /the string "users"/, / {4}\/users/)
  explains(() => GET('/a?b=1', home), /"\?" or "#"/, /request\.query/)
  explains(() => GET('/a#b', home), /"\?" or "#"/)
  explains(() => GET('/a//b', home), /two slashes/, / {4}\/a\/b/)
  explains(() => GET('/a*', home), /"\*" in a place/)
  explains(() => GET('/caf%C3%A9', home), /url encoded/)
  explains(() => GET('/:id?', home), /optional param/, /two routes/)
  explains(() => GET('/:id(\\d+)', home), /do not understand: :id\(/)
  explains(() => GET('/:id.json', home), /do not understand/)
  explains(() => group('/a?b', []), /for group/)
  explains(() => router([{ method: 'GET', path: '/a*', handler: home }]), /"\*" in a place/)
})

test('unusual paths that do work are left alone', async () => {
  for (const [path, wanted] of [['/café', '/caf%C3%A9'], ['/100%', '/100%25'], ['/a:b', '/a:b'], ['/a b', '/a%20b'], ['/:user-id', '/1'], ['/:größe', '/1'], ['/files/*/', '/files/a']]) {
    assert.deepEqual(await router([GET(path, home)])({ method: 'GET', path: wanted }), home(), path)
  }
})

test('routes explain handlers that were already called', () => {
  explains(() => GET('/a', home()), /but I got a response/, /already called/)
  explains(() => GET('/a', Promise.resolve()), /but I got a promise/, /already called/)
  explains(() => GET('/a', undefined), /Is the handler imported/)
  explains(() => GET('/a', 'home'), /the string "home"/)
})

test('response helpers notice a missing await', () => {
  explains(() => withHeaders({ a: 'b' }, Promise.resolve(home())), /got a promise/, /await missing/)
  explains(() => json(200, Promise.resolve({})), /promise/, /await missing/)
  explains(() => send(200, Promise.resolve('')), /promise/, /await missing/)
})

test('response helpers explain values they can not use', () => {
  explains(() => withHeaders('a', home()), /the string "a"/)
  explains(() => withHeaders(new Headers({ a: 'b' }), home()), /Object\.fromEntries/)
  explains(() => withHeaders([['a', 'b']], home()), /a list/)
  explains(() => withHeaders({ a: 'b' }, undefined), /got undefined/)
  explains(() => send('hello', 200), /the string "hello"/, /status comes first/)
  explains(() => json(200, home), /turn a function into json/)
  explains(() => json(200, Symbol('a')), /turn a symbol into json/)
  explains(() => redirect('/login', 302), /the string "\/login"/, /status comes first/)
  explains(() => redirect(302, new URL('http://a.b')), /url\.href/)
  explains(() => send(200, 'a'.repeat(1)) && send('a'.repeat(500), ''), /"a{40}\.\.\."/)
})

test('withBody() explains missing options right away', () => {
  explains(() => withBody(home), /options for withBody, but I got a function/, /use \{\}/)
  explains(() => withBody(null, home), /got null/)
  explains(() => withBody({}, undefined), /handler for withBody/)
  explains(() => pickText({ a: 'b' }, ['a']), /names of fields for pickText, but I got an object/, /The names come first/)
  explains(() => withBody({ limit: '1mb' }), /the string "1mb"/)
  explains(() => withBody({ keepBytes: 1 }), /keepBytes of withBody has to be true or false/)
})

test('withUpload() explains missing options right away', () => {
  explains(() => withUpload(home), /options for withUpload, but I got a function/, /use \{\}/)
  explains(() => withUpload({}, undefined), /handler for withUpload/)
  explains(() => withUpload({ limit: '1mb' }), /limit of withUpload, but I got the string "1mb"/)
})

test('serveStatic() explains a missing folder', () => {
  explains(() => serveStatic({ root: 'no-such-folder' }), /does not exist: .*no-such-folder/, /folder you run node in/)
})

test('listen() explains a missing app or options', async () => {
  const cases = [
    [[{ port: 0 }], /need an app .* got undefined/],
    [[{ port: 0 }, [GET('/', home)]], /go through router first/],
    [[router([]), { port: 0 }], /options come first/],
    [[3000, router([])], /listen\({ port: 3000 }, app\)/],
    [[null, router([])], /got null/],
    [[{ port: 0, onError: 'oops' }, router([])], /function for onError/]
  ]

  for (const [args, pattern] of cases) {
    await assert.rejects(listen(...args), { name: 'TypeError', message: pattern })
  }

  explains(() => toListener(undefined), /need an app/)
})

test('users never see the explanation, only the developer does', async t => {
  const log = t.mock.method(console, 'error', () => {})
  const { url, close } = await listen({ port: 0 }, router([GET('/users/:id', () => {})]))

  t.after(() => close())

  const res = await fetch(`${url}/users/1?token=secret`)

  assert.equal(res.status, 500)
  assert.doesNotMatch(await res.text(), /handler|Hint|return/)

  const logged = String(log.mock.calls[0].arguments[0])

  assert.match(logged, /The handler for GET \/users\/1 has to return a response, but it returned undefined/)
  assert.match(logged, /return missing/)
  assert.doesNotMatch(logged, /secret/)
})

test('onError has to return a response as well', async t => {
  const log = t.mock.method(console, 'error', () => {})
  const { url, close } = await listen({ port: 0, onError: () => {} }, () => { throw new Error('oops') })

  t.after(() => close())

  assert.equal((await fetch(url)).status, 500)
  assert.match(String(log.mock.calls[0].arguments[0]), /onError for GET \/ has to return a response/)
})

test('the stack trace starts at the line with the mistake', async () => {
  const app = router([GET('/late', () => json(200, undefined))])
  const mistakes = [
    () => GET('/a'),
    () => send('a', 200),
    () => router([[undefined]]),
    () => router([GET('/:a', home), GET('/:b', home)]),
    () => listen(3000, app),
    () => app({ method: 'GET', path: '/late' })
  ]

  for (const mistake of mistakes) {
    await assert.rejects(async () => mistake(), error => {
      const [first] = error.stack.slice(`TypeError: ${error.message}\n`.length).split('\n')

      assert.match(first, /^ {4}at .*mistakes\.spec\.js:\d+:\d+/)

      return true
    })
  }
})

test('the stack trace is complete when there is no line to point at', async t => {
  const log = t.mock.method(console, 'error', () => {})
  const { url, close } = await listen({ port: 0 }, router([GET('/', () => {})]))

  t.after(() => close())
  await fetch(url)

  assert.match(log.mock.calls[0].arguments[0].stack, /\n {4}at .*server\.js/)
})
