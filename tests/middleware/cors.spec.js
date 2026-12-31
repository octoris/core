import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST, json, listen, router, send, withBody, withCors } from '../../lib/index.js'

const site = 'https://a.example'
const app = router([GET('/', () => send(200, 'home')), POST('/', () => json(201, 1))])
const allow = 'access-control-allow-origin'

function get (origin, headers) {
  return { method: 'GET', path: '/', headers: { ...(origin && { origin }), ...headers } }
}

function preflight (origin, headers) {
  return { method: 'OPTIONS', path: '/', headers: { origin, 'access-control-request-method': 'PUT', ...headers } }
}

/**
 * Checks that options are refused with a reason and an example
 * @sig refuses : (Object, RegExp...) -> undefined
 */
function refuses (options, ...patterns) {
  assert.throws(() => withCors(options, app), error => {
    assert.equal(error.code, 'OCTORIS_INVALID_OPTIONS')
    patterns.forEach(pattern => assert.match(error.message, pattern))
    assert.match(error.message, /\n\nTry something like this:\n\n {4}\S/)

    return true
  })
}

test('withCors() lets a website read responses', async () => {
  const { status, headers, body } = await withCors({ origin: site }, app)(get(site))

  assert.deepEqual([status, body, headers[allow], headers.vary], [200, 'home', site, ['origin']])
  assert.equal(headers['access-control-allow-credentials'], undefined)
})

test('withCors() only lets in websites from the list', async () => {
  const handler = withCors({ origin: [site, 'http://localhost:5173'], credentials: true, expose: ['x-a'] })(app)

  assert.equal((await handler(get('http://localhost:5173'))).headers[allow], 'http://localhost:5173')

  for (const origin of ['https://evil.example', `${site}.evil.example`, 'http://a.example', 'https://sub.a.example', 'null', '*', '', undefined]) {
    for (const request of [get(origin), preflight(origin)]) {
      const { headers } = await handler(request)

      assert.deepEqual(Object.keys(headers).filter(name => name.startsWith('access-control')), [], String(origin))
      assert.match(String(headers.vary), /^origin/)
    }
  }
})

test('withCors() can let in every website, without cookies', async () => {
  const { headers } = await withCors({ origin: '*' }, app)(get('https://any.example'))

  assert.deepEqual([headers[allow], headers.vary], ['*', undefined])
})

test('withCors() answers when a browser asks for permission', async () => {
  const handler = withCors({ origin: site, credentials: true, maxAge: 60 }, () => assert.fail('the app should not run'))
  const { status, headers, body } = await handler(preflight(site, { 'access-control-request-headers': 'content-type,x-a' }))

  assert.deepEqual([status, body], [204, ''])
  assert.deepEqual(headers, {
    vary: 'origin, access-control-request-method, access-control-request-headers',
    [allow]: site,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'PUT',
    'access-control-allow-headers': 'content-type,x-a',
    'access-control-max-age': '60'
  })
  assert.equal((await handler(preflight(site))).headers['access-control-allow-headers'], undefined)
})

test('withCors() leaves other OPTIONS requests to the app', async () => {
  const handler = withCors({ origin: site }, app)

  assert.equal((await handler({ method: 'OPTIONS', path: '/', headers: { origin: site } })).status, 405)
  assert.equal((await handler({ method: 'OPTIONS', path: '/' })).status, 405)
})

test('withCors() keeps the headers of a response', async () => {
  const response = { status: 200, headers: { Vary: 'accept', 'x-total': '3' }, body: '' }
  const { headers } = await withCors({ origin: site, expose: ['x-total', 'x-b'] }, () => response)(get(site))

  assert.deepEqual(headers, { 'x-total': '3', [allow]: site, 'access-control-expose-headers': 'x-total, x-b', vary: ['accept', 'origin'] })
})

test('withCors() explains options that can not work', () => {
  refuses(undefined, /options for withCors, but I got undefined/)
  refuses(app, /The options come first/)
  refuses({}, /origin for withCors, but I got undefined/)
  refuses({ origin: [] }, /an empty list/)
  refuses({ origin: [site, /a/] }, /but I got an object/)
  refuses({ origin: `${site}/` }, /would never match/, / {4}withCors\(\{ origin: 'https:\/\/a\.example' \}/)
  refuses({ origin: 'https://A.example:443/path' }, / {4}withCors\(\{ origin: 'https:\/\/a\.example' \}/)
  refuses({ origin: 'https://café.example' }, /origin: 'https:\/\/xn--/)
  refuses({ origin: 'a.example' }, /would never match/, /origin: 'https:\/\/example\.com'/)
  refuses({ origin: 'localhost:3000' }, /would never match/)
  refuses({ origin: 'null' }, /would never match/)
  refuses({ origin: ['*', site] }, /the others do not do anything/)
  refuses({ origin: '*', credentials: true }, /cookies for every website/)
  refuses({ origin: site, credentials: 'true' }, /true or false/)
  refuses({ origin: site, expose: 'x-a' }, /list with names of headers/)
  refuses({ origin: site, expose: ['a\r\nb'] }, /list with names of headers/)
  refuses({ origin: site, maxAge: '1' }, /whole number of seconds/)
  refuses({ origin: site, methods: ['GET'] }, /option methods/, /no options for those/)
  assert.throws(() => withCors({ origin: site }, undefined), { code: 'OCTORIS_INVALID_HANDLER' })
  assert.equal(typeof withCors({ origin: 'capacitor://localhost' }, app), 'function')
})

test('withCors() works with a real server, also for errors', async t => {
  const cors = withCors({ origin: site })
  const { url, close } = await listen({
    port: 0,
    onError: (error, request) => cors(() => json(500, { error: error.message }))(request)
  }, cors(router([POST('/', withBody({}, ({ body }) => json(201, body))), GET('/', () => { throw new Error('oops') })])))

  t.after(() => close())

  const asked = await fetch(url, { method: 'OPTIONS', headers: { origin: site, 'access-control-request-method': 'POST' } })
  const sent = await fetch(url, { method: 'POST', headers: { origin: site, 'content-type': 'application/json' }, body: '{"a":1}' })
  const failed = await fetch(url, { headers: { origin: site } })

  assert.deepEqual([asked.status, asked.headers.get(allow)], [204, site])
  assert.deepEqual([sent.status, sent.headers.get(allow), sent.headers.get('vary'), await sent.json()], [201, site, 'origin', { a: 1 }])
  assert.deepEqual([failed.status, failed.headers.get(allow)], [500, site])
})
