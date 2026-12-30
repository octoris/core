const { test } = require('node:test')
const assert = require('node:assert/strict')
const methods = require('../lib/methods')

const names = ['CONNECT', 'DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT', 'TRACE']

test('methods exports every http method', () => {
  assert.deepEqual(Object.keys(methods), names)
})

for (const name of names) {
  test(`${name}(handler, middleware) without middleware`, () => {
    const handler = () => true
    const result = methods[name](handler)

    assert.deepEqual(result, new Map([[name, { fn: handler, middleware: [] }]]))
  })

  test(`${name}(handler, middleware) with middleware`, () => {
    const handler = () => true
    const middleware = [() => false]
    const result = methods[name](handler, middleware)

    assert.deepEqual(result, new Map([[name, { fn: handler, middleware }]]))
  })
}
