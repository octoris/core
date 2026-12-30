const { test } = require('node:test')
const assert = require('node:assert/strict')
const response = require('../lib/response')

const badCode = {
  name: 'TypeError',
  message: 'Code must be provided and it must be a string or number'
}

function mockResponse () {
  return {
    writeHead (code) {
      this.code = code
    },
    end (data) {
      this.ended = true
      this.data = data
    }
  }
}

// Runs a responder the same way the router does, and gives back what was written
async function run (responder, request = {}) {
  const res = mockResponse()
  const respond = await responder

  respond({ response: res, request })

  return res
}

test('response.json(code, data)', async () => {
  const res = await run(response.json(200, { a: 1 }))

  assert.equal(res.code, 200)
  assert.deepEqual(res.data, { a: 1 })
})

test('response.json() Throws error with bad code', () => {
  assert.throws(() => response.json([], { a: 1 }), badCode)
})

test('response.redirect(url, data)', async () => {
  const res = await run(response.redirect('google.com', 'redirect'))

  assert.equal(res.code, 302)
  assert.equal(res.data, 'redirect')
})

test('response.redirect() Sends no data if method is HEAD', async () => {
  const res = await run(response.redirect('google.com', 'redirect'), { method: 'HEAD' })

  assert.equal(res.ended, true)
  assert.equal(res.data, undefined)
})

test('response.send(code, data)', async () => {
  const res = await run(response.send(200, 'google.com'))

  assert.equal(res.code, 200)
  assert.equal(res.data, 'google.com')
})

test('response.send() Throws error with bad code', () => {
  assert.throws(() => response.send([], { a: 1 }), badCode)
})

test('response.send() Sends no data if method is HEAD', async () => {
  const res = await run(response.send(200, 'redirect'), { method: 'HEAD' })

  assert.equal(res.ended, true)
  assert.equal(res.data, undefined)
})
