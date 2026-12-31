import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET, listen, parseCookies, router, send, withCookie, withHeaders, withoutCookie } from '../../lib/index.js'

const ok = send(200, 'ok')
const safe = 'Path=/; HttpOnly; Secure; SameSite=Lax'

function parse (cookie) {
  return { ...parseCookies({ headers: { cookie } }) }
}

function setCookies (response) {
  return response.headers['set-cookie']
}

/**
 * Checks that options are refused with a code, a reason and an example
 * @sig refuses : (Object, RegExp) -> undefined
 */
function refuses (options, pattern) {
  assert.throws(() => withCookie({ name: 'a', value: 'b', ...options }, ok), error => {
    assert.equal(error.code, 'OCTORIS_INVALID_COOKIE')
    assert.match(error.message, pattern)
    assert.match(error.message, /\n\nTry something like this:\n\n {4}\S/)

    return true
  })
}

test('parseCookies() reads the cookies of a request', () => {
  assert.deepEqual(parse('a=1; b=two=2;c="3"; d=%F0%9F%8E%89; e='), { a: '1', b: 'two=2', c: '3', d: '🎉', e: '' })
  assert.deepEqual(parse('a=first; a=second'), { a: 'first' })
  assert.deepEqual(parse(''), {})
  assert.deepEqual({ ...parseCookies({}) }, {})
})

test('parseCookies() survives anything a user sends', () => {
  assert.deepEqual(parse('a=%; ;;=; nope; b=%E0%A4%A; c="'), { a: '%', '': '', b: '%E0%A4%A', c: '"' })

  const cookies = parseCookies({ headers: { cookie: '__proto__=evil; constructor=evil' } })

  assert.equal(cookies.toString, undefined)
  assert.equal(cookies.constructor, 'evil')
  assert.equal({}.evil, undefined)
  assert.throws(() => parseCookies(), { code: 'OCTORIS_INVALID_COOKIE' })
})

test('withCookie() is safe by default', () => {
  assert.deepEqual(setCookies(withCookie({ name: 'a', value: 'b' }, ok)), [`a=b; ${safe}`])
  assert.deepEqual(setCookies(ok), undefined)
})

test('withCookie() takes options', () => {
  const options = { name: 'a', value: 'b', maxAge: 60, path: '/x', domain: 'a.example', httpOnly: false, secure: false, sameSite: 'strict' }

  assert.deepEqual(setCookies(withCookie(options)(ok)), ['a=b; Max-Age=60; Domain=a.example; Path=/x; SameSite=Strict'])
  assert.deepEqual(setCookies(withCookie({ name: '__Host-a', value: '', sameSite: 'none' }, ok)), ['__Host-a=; Path=/; HttpOnly; Secure; SameSite=None'])
})

test('withCookie() keeps the cookies and headers that are already there', () => {
  const byHand = { status: 200, headers: { 'Set-Cookie': 'a=1', 'x-a': 'b' }, body: '' }
  const response = withCookie({ name: 'c', value: '3' }, withCookie({ name: 'b', value: '2' }, byHand))

  assert.deepEqual(response.headers, { 'x-a': 'b', 'set-cookie': ['a=1', `b=2; ${safe}`, `c=3; ${safe}`] })
  assert.deepEqual(byHand.headers, { 'Set-Cookie': 'a=1', 'x-a': 'b' })
  assert.equal(setCookies(withCookie({ name: 'b', value: '2' }, { status: 204 })).length, 1)
})

test('withCookie() encodes values, so they can not add options or headers', () => {
  for (const value of ['b; Domain=evil.example', 'a\r\nset-cookie: b=c', '🎉 "quotes", \\ and = %41', JSON.stringify({ a: [1] })]) {
    const [cookie] = setCookies(withCookie({ name: 'a', value }, ok))
    const [pair, ...rest] = cookie.split('; ')

    assert.match(cookie, /^[ -~]+$/)
    assert.equal(rest.join('; '), safe)
    assert.equal(parse(pair).a, value)
  }

  assert.match(setCookies(withCookie({ name: 'a', value: '\ud800' }, ok))[0], /^a=%EF%BF%BD;/)
})

test('withoutCookie() removes a cookie with the options it was set with', () => {
  const options = { name: 'a', value: 'b', maxAge: 60, path: '/x', secure: false }

  assert.deepEqual(setCookies(withoutCookie({ name: 'a' }, ok)), [`a=; Max-Age=0; ${safe}`])
  assert.deepEqual(setCookies(withoutCookie(options)(ok)), ['a=; Max-Age=0; Path=/x; HttpOnly; SameSite=Lax'])
})

test('withCookie() explains cookies a browser would drop', () => {
  refuses({ name: undefined }, /name for the cookie, but I got undefined/)
  refuses({ name: 'a b' }, /no spaces/)
  refuses({ name: 'a=b' }, /name for the cookie/)
  refuses({ name: 'a\n' }, /name for the cookie/)
  refuses({ value: 1 }, /the number 1[^]*String\(value\)/)
  refuses({ value: 'a'.repeat(4096) }, /4097 bytes/)
  refuses({ maxAge: 1.5 }, /whole number of seconds/)
  refuses({ maxAge: -1 }, /whole number of seconds/)
  refuses({ expires: new Date() }, /option expires[^]*Use maxAge/)
  refuses({ httponly: false }, /option httponly[^]*httpOnly/)
  refuses({ path: 'a' }, /starts with "\/"/)
  refuses({ path: '/; Domain=evil.example' }, /starts with "\/"/)
  refuses({ path: '/\n' }, /starts with "\/"/)
  refuses({ domain: 'https://a.example' }, /domain like example\.com/)
  refuses({ secure: 'false' }, /secure of the cookie a has to be true or false/)
  refuses({ sameSite: 'Lax' }, /'strict', 'lax' or 'none'/)
  refuses({ sameSite: 'none', secure: false }, /without secure/)
  refuses({ httpOnly: 0 }, /httpOnly of the cookie a has to be true or false/)
  refuses({ name: '__Secure-a', secure: false }, /promises that the cookie is secure/)
  refuses({ name: '__Host-a', secure: false }, /promises that the cookie is secure/)
  refuses({ name: '__Host-a', path: '/a' }, /only for this host/)
  refuses({ name: '__Host-a', domain: 'a.example' }, /only for this host/)
})

test('withCookie() and withoutCookie() explain wrong arguments', () => {
  assert.throws(() => withCookie('a', ok), { code: 'OCTORIS_INVALID_COOKIE', message: /options for withCookie, but I got the string "a"/ })
  assert.throws(() => withoutCookie(null, ok), { code: 'OCTORIS_INVALID_COOKIE', message: /options for withoutCookie/ })
  assert.throws(() => withCookie({ name: 'a', value: 'b' }, undefined), { code: 'OCTORIS_NO_RESPONSE' })
  assert.throws(() => withoutCookie({ name: 'a' }, Promise.resolve(ok)), { code: 'OCTORIS_NO_RESPONSE', message: /await missing/ })
})

test('cookies survive a trip to a real client and back', async t => {
  const set = [withCookie({ name: 'a', value: 'b; c' }), withCookie({ name: 'd', value: '🎉' }), withHeaders({ 'x-a': 'b' })]
  const { url, close } = await listen({ port: 0 }, router([
    GET('/set', () => set.reduce((response, fn) => fn(response), ok)),
    GET('/read', request => send(200, JSON.stringify(parseCookies(request))))
  ]))

  t.after(() => close())

  const cookies = (await fetch(`${url}/set`)).headers.getSetCookie()
  const cookie = cookies.map(item => item.split(';')[0]).join('; ')

  assert.equal(cookies.length, 2)
  assert.deepEqual(await (await fetch(`${url}/read`, { headers: { cookie } })).json(), { a: 'b; c', d: '🎉' })
})
