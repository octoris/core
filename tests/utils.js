const { test } = require('node:test')
const assert = require('node:assert/strict')
const utils = require('../lib/utils')

test('utils.mergeMaps()', () => {
  const foo = new Map([['a', 1]])
  const bar = new Map([['b', 2]])
  const foobar = utils.mergeMaps([foo, bar])

  assert.deepEqual(foobar, new Map([['a', 1], ['b', 2]]))
})

test('utils.findInMap()', () => {
  const data = new Map([['a', 1], ['b', 2], ['c', 3]])

  assert.deepEqual(utils.findInMap(x => x[1] > 2, data), ['c', 3])
})

test('utils.set()', () => {
  const data = new Map()

  assert.deepEqual(utils.set('foo', 'bar', data), new Map([['foo', 'bar']]))
})

test('utils.get()', () => {
  const data = new Map([['foo', 'bar']])

  assert.equal(utils.get('foo', data), 'bar')
})
