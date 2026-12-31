import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { json, redirect, send, withHeaders } from '../../lib/responses/responses.js'

test('send(status, body) describes a text response', () => {
  assert.deepEqual(send(200, 'Hello'), {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8' },
    body: 'Hello'
  })
})

test('send() takes bytes and streams', () => {
  const headers = { 'content-type': 'application/octet-stream' }
  const bytes = Buffer.from('hi')
  const stream = Readable.from(['hi'])

  assert.deepEqual(send(200, bytes), { status: 200, headers, body: bytes })
  assert.equal(send(200, stream).body, stream)
})

test('send() leaves out the content type when there is nothing to send', () => {
  assert.deepEqual(send(204, ''), { status: 204, headers: {}, body: '' })
})

test('send() throws on a body it can not send', () => {
  for (const body of [{ a: 1 }, 42, null, undefined]) {
    assert.throws(() => send(200, body), { name: 'TypeError', message: /Use json/ })
  }
})

test('json(status, data) turns data into a json string', () => {
  assert.deepEqual(json(201, { id: 1 }), {
    status: 201,
    headers: { 'content-type': 'application/json' },
    body: '{"id":1}'
  })
  assert.equal(json(200, null).body, 'null')
})

test('json() throws on data json does not support', () => {
  assert.throws(() => json(200, undefined), { name: 'TypeError', message: /undefined/ })
})

test('send() and json() throw on a bad status', () => {
  for (const status of ['200', 99, 101, 600, 200.5, undefined]) {
    assert.throws(() => send(status, ''), { name: 'TypeError', message: /status/ })
    assert.throws(() => json(status, {}), { name: 'TypeError', message: /status/ })
  }
})

test('redirect(status, url) sets an encoded location', () => {
  assert.deepEqual(redirect(302, '/café'), { status: 302, headers: { location: '/caf%C3%A9' }, body: '' })
})

function location (url) {
  return redirect(302, url).headers.location
}

test('redirect() leaves the parts of a url that are already encoded alone', () => {
  assert.equal(location('/a%20b c?d=100%&e=%zz'), '/a%20b%20c?d=100%25&e=%25zz')
  assert.equal(location('http://[::1]:3000/a|b'), 'http://[::1]:3000/a|b')
  assert.equal(location('/🎉\ud800'), '/%F0%9F%8E%89%EF%BF%BD')
})

test('redirect() does not let a url add extra headers', () => {
  assert.equal(redirect(302, '/a\r\nset-cookie: x').headers.location, '/a%0D%0Aset-cookie:%20x')
})

test('redirect() throws on a status or url that can not redirect', () => {
  assert.throws(() => redirect(200, '/'), { name: 'TypeError', message: /status that redirects/ })
  assert.throws(() => redirect(302, undefined), { name: 'TypeError', message: /url to redirect to/ })
})

test('withHeaders(headers, response) adds and replaces headers in any case', () => {
  const original = send(200, 'a,b')
  const result = withHeaders({ 'Content-Type': 'text/csv', 'X-Count': '2' }, original)

  assert.deepEqual(result, { status: 200, headers: { 'content-type': 'text/csv', 'x-count': '2' }, body: 'a,b' })
  assert.deepEqual(original.headers, { 'content-type': 'text/html; charset=utf-8' })
})

test('every response helper is curried', () => {
  assert.deepEqual(send(200)('a'), send(200, 'a'))
  assert.deepEqual(json(200)({ a: 1 }), json(200, { a: 1 }))
  assert.deepEqual(redirect(301)('/'), redirect(301, '/'))
  assert.deepEqual(withHeaders({ a: 'b' })(send(200, 'a')), withHeaders({ a: 'b' }, send(200, 'a')))
})
