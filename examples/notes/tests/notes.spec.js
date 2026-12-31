import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start, startBrowser } from './browser.js'

const note = { title: 'Groceries', text: 'milk\r\n<b>bread</b>' }

/**
 * Starts the app with someone who is logged in, and wrote one note
 * @sig startWithNote : () -> Promise { app : Handler, visit : Function, path : String }
 */
async function startWithNote () {
  const { app, visit } = start()

  await visit('POST', '/signup', { name: 'jim', password: 'correct horse' })

  const { headers } = await visit('POST', '/notes', note)

  return { app, visit, path: headers.location }
}

test('someone can write, change and delete a note', async () => {
  const { visit, path } = await startWithNote()
  const { body } = await visit('GET', path)

  assert.match(body, /<h1>Groceries<\/h1>/)
  assert.match(body, /milk\n&lt;b&gt;bread&lt;\/b&gt;<\/div>/)
  assert.match((await visit('GET', '/')).body, new RegExp(`<a href="${path}">Groceries</a>`))
  assert.match((await visit('GET', `${path}/edit`)).body, />\nmilk\n&lt;b&gt;/)

  assert.equal((await visit('POST', path, { title: 'Shopping', text: '' })).headers.location, path)
  assert.match((await visit('GET', path)).body, /<h1>Shopping<\/h1>/)

  assert.equal((await visit('POST', `${path}/delete`)).status, 303)
  assert.equal((await visit('GET', path)).status, 404)
  assert.match((await visit('GET', '/')).body, /any notes yet/)
})

test('a note that is not right keeps what was written', async () => {
  const { visit, path } = await startWithNote()

  for (const url of ['/notes', path]) {
    const { status, body } = await visit('POST', url, { title: '  ', text: 'a long story' })

    assert.equal(status, 400)
    assert.match(body, new RegExp(`action="${url}"[^]*id="title-error"[^]*a long story</textarea>`))
  }

  assert.equal((await visit('POST', '/notes')).status, 400)
  assert.match((await visit('GET', path)).body, /<h1>Groceries<\/h1>/)
})

test('a note can only be reached by the one who wrote it', async () => {
  const { app, visit, path } = await startWithNote()
  const stranger = startBrowser(app)
  const requests = [['GET', path], ['GET', `${path}/edit`], ['POST', path, { title: 'Mine', text: '' }],
    ...['delete', 'share', 'unshare'].map(action => ['POST', `${path}/${action}`])]

  for (const request of [...requests, ['GET', '/notes/new'], ['POST', '/notes', note]]) {
    const { status, headers } = await stranger(...request)

    assert.deepEqual([status, headers.location], [303, '/login'], request.join(' '))
  }

  await stranger('POST', '/signup', { name: 'bob', password: 'battery staple' })

  for (const request of requests) {
    assert.equal((await stranger(...request)).status, 404, request.join(' '))
  }

  assert.doesNotMatch((await stranger('GET', '/')).body, /Groceries/)
  assert.match((await visit('GET', path)).body, /Groceries[^]*Share with a link/)
})

test('anyone can read a shared note, until it is not shared anymore', async () => {
  const { app, visit, path } = await startWithNote()
  const stranger = startBrowser(app)

  await visit('POST', `${path}/share`)

  const [link] = (await visit('GET', path)).body.match(/\/shared\/[\w-]{22}/)
  const { status, headers, body } = await stranger('GET', link)

  assert.deepEqual([status, headers['x-robots-tag']], [200, 'noindex'])
  assert.match(body, /Shared by jim[^]*milk/)
  assert.doesNotMatch(body, /Edit|Delete/)

  await visit('POST', `${path}/unshare`)
  assert.equal((await stranger('GET', link)).status, 404)
})

test('ids that make no sense are not found', async () => {
  const { visit } = await startWithNote()

  for (const id of ['99', '-1', 'abc', '1 OR 1=1', '9'.repeat(40), 'null']) {
    assert.equal((await visit('GET', `/notes/${id}`)).status, 404, id)
  }

  assert.equal((await visit('GET', '/shared/null')).status, 404)
})
