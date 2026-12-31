import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start } from './browser.js'

const jim = { name: 'jim', password: 'correct horse' }

/**
 * Starts the app with a user, and gives back a function that calls the api as that user
 * @sig startApi : () -> Promise { app : Handler, visit : Function, call : (String, String, Object) -> Promise Object }
 */
async function startApi () {
  const { app, visit } = start()

  await visit('POST', '/signup', jim)

  const { body } = await app({ method: 'POST', path: '/api/session', body: jim })
  const headers = { authorization: `Bearer ${JSON.parse(body).token}` }

  async function call (method, path, body) {
    const response = await app({ method, path: `/api${path}`, body, headers })

    return { ...response, data: response.body && JSON.parse(response.body) }
  }

  return { app, visit, call }
}

test('a program can write, change and delete a note', async () => {
  const { visit, call } = await startApi()
  const { status, headers, data } = await call('POST', '/notes', { title: 'Groceries', text: 'milk' })

  assert.deepEqual([status, headers.location], [201, `/api/notes/${data.id}`])
  assert.deepEqual({ ...data, updatedAt: '' }, { id: data.id, title: 'Groceries', text: 'milk', updatedAt: '', isShared: false })
  assert.match(data.updatedAt, /^\d{4}-\d\d-\d\dT/)
  assert.deepEqual((await call('GET', '/notes')).data, [data])
  assert.match((await visit('GET', '/')).body, /Groceries/)

  const path = `/notes/${data.id}`

  assert.equal((await call('PUT', path, { title: 'Shopping', text: '' })).data.title, 'Shopping')
  assert.equal((await call('GET', path)).data.title, 'Shopping')
  assert.equal((await call('DELETE', path)).status, 204)

  for (const method of ['GET', 'PUT', 'DELETE']) {
    assert.equal((await call(method, path, {})).status, 404)
  }
})

test('the api says what is wrong', async () => {
  const { app, call } = await startApi()

  for (const body of [undefined, [], { title: 1 }, { title: 'a'.repeat(101) }]) {
    const { status, data } = await call('POST', '/notes', body)

    assert.deepEqual([status, data], [400, { errors: { title: 'Use 1 to 100 characters' } }])
  }

  assert.deepEqual((await call('GET', '/nope')).data, { error: 'There is nothing here' })
  assert.deepEqual((await call('PATCH', '/notes')).data, { error: 'PATCH is not allowed here' })
  assert.equal((await app({ method: 'POST', path: '/api/session', body: { ...jim, password: 'nope' } })).status, 401)
})

test('the api needs a token, a cookie is not enough', async () => {
  const { app, visit, call } = await startApi()

  assert.equal((await visit('GET', '/api/notes')).status, 401)

  for (const headers of [undefined, {}, { authorization: 'Bearer' }, { authorization: 'Bearer nope' }, { authorization: 'Basic amlt' }]) {
    const response = await app({ method: 'GET', path: '/api/notes', headers })

    assert.deepEqual([response.status, response.headers['www-authenticate']], [401, 'Bearer'])
  }

  assert.equal((await call('DELETE', '/session')).status, 204)
  assert.equal((await call('GET', '/notes')).status, 401)
})

test('the api only shows your own notes', async () => {
  const { app, visit, call } = await startApi()
  const { id } = (await call('POST', '/notes', { title: 'Secret' })).data

  await visit('POST', '/logout')
  await visit('POST', '/signup', { ...jim, name: 'bob' })

  const { body } = await app({ method: 'POST', path: '/api/session', body: { ...jim, name: 'bob' } })
  const headers = { authorization: `Bearer ${JSON.parse(body).token}` }

  for (const method of ['GET', 'PUT', 'DELETE']) {
    assert.equal((await app({ method, path: `/api/notes/${id}`, headers, body: { title: 'Mine' } })).status, 404)
  }

  assert.equal((await app({ method: 'GET', path: '/api/notes', headers })).body, '[]')
  assert.equal((await call('GET', `/notes/${id}`)).data.title, 'Secret')
})
