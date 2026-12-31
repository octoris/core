import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST, compose, router, send, withCors, withSameOrigin } from '../../lib/index.js'

const app = router([GET('/', () => send(200, 'read')), POST('/', () => send(200, 'changed'))])
const friend = 'https://friend.example'

async function post (handler, headers) {
  return (await handler({ method: 'POST', path: '/', headers })).status
}

/**
 * Checks that options are refused with a reason and an example
 * @sig refuses : (Object, RegExp...) -> undefined
 */
function refuses (options, ...patterns) {
  assert.throws(() => withSameOrigin(options, app), error => {
    assert.equal(error.code, 'OCTORIS_INVALID_OPTIONS')
    patterns.forEach(pattern => assert.match(error.message, pattern))
    assert.match(error.message, /\n\nTry something like this:\n\n {4}\S/)

    return true
  })
}

test('withSameOrigin() refuses changes from another website', async () => {
  const handler = withSameOrigin({}, app)

  for (const headers of [
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
    { 'sec-fetch-site': 'cross-site', origin: 'https://a.example', host: 'a.example' },
    { origin: 'https://evil.example', host: 'a.example' },
    { origin: 'https://a.example.evil.example', host: 'a.example' },
    { origin: 'http://a.example:8080', host: 'a.example' },
    { origin: 'null', host: 'a.example' },
    { origin: '', host: 'a.example' },
    { origin: 'https://evil.example' }
  ]) {
    assert.equal(await post(handler, headers), 403, JSON.stringify(headers))
  }

  const { reason } = await handler({ method: 'DELETE', path: '/', headers: { 'sec-fetch-site': 'cross-site' } })

  assert.equal(reason, 'This request came from another website')
})

test('withSameOrigin() lets your own website and programs through', async () => {
  const handler = withSameOrigin({})(app)

  for (const headers of [
    undefined,
    {},
    { host: 'a.example' },
    { 'sec-fetch-site': 'same-origin' },
    { 'sec-fetch-site': 'none' },
    { origin: 'https://a.example', host: 'a.example' },
    { origin: 'http://a.example:8080', host: 'a.example:8080' }
  ]) {
    assert.equal(await post(handler, headers), 200, JSON.stringify(headers))
  }
})

test('withSameOrigin() lets everyone read', async () => {
  const { body } = await withSameOrigin({}, app)({ method: 'GET', path: '/', headers: { 'sec-fetch-site': 'cross-site' } })

  assert.equal(body, 'read')
})

test('withSameOrigin() can trust other websites, also together with withCors()', async () => {
  const handler = compose(withCors({ origin: friend }), withSameOrigin({ allow: friend }))(app)

  assert.equal(await post(handler, { 'sec-fetch-site': 'cross-site', origin: friend }), 200)
  assert.equal(await post(handler, { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }), 403)
  assert.equal(await post(withSameOrigin({ allow: ['https://a.example', friend] }, app), { origin: friend }), 200)
})

test('withSameOrigin() explains options that can not work', () => {
  refuses(undefined, /options for withSameOrigin, but I got undefined/)
  refuses(app, /use \{\} when you do not need any/)
  refuses({ origin: friend }, /option origin/, /only option is allow/)
  refuses({ allow: [friend, 1] }, /the number 1/)
  refuses({ allow: null }, /but I got null/)
  refuses({ allow: '*' }, /can not allow every website/)
  refuses({ allow: `${friend}/` }, /would never match/, /allow: 'https:\/\/friend\.example'/)
  assert.throws(() => withSameOrigin({}, undefined), { code: 'OCTORIS_INVALID_HANDLER' })
})
