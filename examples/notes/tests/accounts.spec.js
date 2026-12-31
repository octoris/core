import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../app.js'
import { openDatabase } from '../database.js'

const jim = { name: 'jim', password: 'correct horse' }

/**
 * A browser for tests, it remembers cookies between requests
 * @sig startBrowser : Handler -> (String, String, Object) -> Promise Response
 */
function startBrowser (app) {
  const cookies = new Map()

  return async (method, path, body, headers = {}) => {
    const cookie = [...cookies].map(pair => pair.join('=')).join('; ')
    const response = await app({ method, path, body, headers: { cookie, ...headers } })

    for (const line of response.headers['set-cookie'] ?? []) {
      const [pair, ...options] = line.split('; ')
      const [name, value] = pair.split('=')

      options.includes('Max-Age=0') ? cookies.delete(name) : cookies.set(name, value)
    }

    return response
  }
}

function start () {
  const db = openDatabase(':memory:')
  const app = createApp(db)

  return { db, app, visit: startBrowser(app) }
}

test('someone can sign up, log out and log in again', async () => {
  const { visit } = start()

  assert.match((await visit('GET', '/')).body, /<a href="\/signup">/)

  const signedUp = await visit('POST', '/signup', jim)

  assert.deepEqual([signedUp.status, signedUp.headers.location], [303, '/'])
  assert.match((await visit('GET', '/')).body, /Hi jim!/)
  assert.equal((await visit('GET', '/login')).status, 303)

  await visit('POST', '/logout')
  assert.doesNotMatch((await visit('GET', '/')).body, /Hi jim!/)

  assert.equal((await visit('POST', '/login', { ...jim, name: 'JIM' })).status, 303)
  assert.match((await visit('GET', '/')).body, /Hi jim!/)
})

test('a wrong password and an unknown name get the same answer', async () => {
  const { visit } = start()

  await visit('POST', '/signup', jim)

  const wrong = await visit('POST', '/login', { ...jim, password: 'nope' })
  const unknown = await visit('POST', '/login', { ...jim, name: 'bob' })

  assert.equal(wrong.status, 401)
  assert.equal(unknown.body, wrong.body.replace('value="jim"', 'value="bob"'))
})

test('signing up says what is wrong', async () => {
  const { visit } = start()
  const { status, body } = await visit('POST', '/signup', { name: '<b>', password: 'short' })

  assert.equal(status, 400)
  assert.match(body, /value="&lt;b&gt;"/)
  assert.match(body, /id="name-error">Use 3 to 20/)
  assert.match(body, /id="password-error">Use at least 8/)
  assert.doesNotMatch(body, /short/)

  await visit('POST', '/signup', jim)
  assert.equal((await visit('POST', '/signup', { ...jim, name: 'Jim' })).status, 409)
})

test('forms survive anything a user sends', async () => {
  const { visit } = start()

  for (const body of [undefined, null, 'text', 1, [], { name: ['jim', 'bob'], password: { a: 1 } }]) {
    assert.equal((await visit('POST', '/signup', body)).status, 400)
    assert.equal((await visit('POST', '/login', body)).status, 401)
  }
})

test('logging out also stops a copied cookie, and old sessions stop working', async () => {
  const { db, app, visit } = start()
  const copied = (await visit('POST', '/signup', jim)).headers['set-cookie'][0].split(';')[0]

  async function look () {
    return (await app({ method: 'GET', path: '/', headers: { cookie: copied } })).body.includes('Hi jim!')
  }

  assert.equal(await look(), true)
  db.exec('UPDATE sessions SET expires_at = 0')
  assert.equal(await look(), false)
  db.exec('UPDATE sessions SET expires_at = 9999999999')
  await visit('POST', '/logout')
  assert.equal(await look(), false)
})

test('passwords and tokens are not stored as they are', async () => {
  const { db, visit } = start()
  const { headers } = await visit('POST', '/signup', jim)
  const [token] = headers['set-cookie'][0].slice('session='.length).split(';')
  const stored = JSON.stringify([db.prepare('SELECT * FROM users').all(), db.prepare('SELECT * FROM sessions').all()])

  assert.match(stored, /"name":"jim"/)
  assert.equal(stored.includes(jim.password) || stored.includes(token), false)
})

test('another website can not send a form', async () => {
  const { visit } = start()

  assert.equal((await visit('POST', '/signup', jim, { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await visit('POST', '/signup', jim, { 'sec-fetch-site': 'same-origin' })).status, 303)
})

test('every page has the security headers, also when it does not exist', async () => {
  const { visit } = start()

  for (const [path, status] of [['/', 200], ['/nope', 404], ['/public/style.css', 200]]) {
    const response = await visit('GET', path)

    response.body.destroy?.()
    assert.equal(response.status, status)
    assert.match(response.headers['content-security-policy'], /default-src 'self'/)
  }
})
