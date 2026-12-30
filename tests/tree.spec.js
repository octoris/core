import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as tree from '../lib/router/tree.js'
import { fixed, param, route, all } from '../lib/router/index.js'
import { GET } from '../lib/methods/index.js'

test('tree() a current size of 2 tree', () => {
  const home = fixed('home')
  const tmp = fixed('tmp')
  const results = tree.tree(home, new Map([...tmp]))

  assert.deepEqual(results.get('home'), home)
  assert.equal(results.get('home').get('type'), 'static')
})

test('tree() current size of 1', () => {
  const tmp = new Map([['foo', fixed('foo')]])
  const home = fixed('home')
  const results = tree.tree(home, tmp)

  assert.deepEqual(results.get('foo').get('home'), home)
  assert.equal(results.get('foo').get('home').get('type'), 'static')
})

test('tree() current size of 3', () => {
  const tmp = new Map([['foo', fixed('foo')], ['bar', fixed('bar')], ['baz', fixed('baz')]])
  const home = fixed('home')
  const results = tree.tree(home, tmp)

  assert.deepEqual(results.get('baz').get('home'), home)
  assert.equal(results.get('baz').get('home').get('type'), 'static')
})

test('searchTree() Root level', () => {
  const home = fixed('/')
  home.set('methods', () => {})
  const treeMap = tree.tree(home, new Map())
  const results = tree.searchTree(treeMap, '/')

  assert.equal(results.get('name'), '/')
  assert.equal(results.get('type'), 'static')
})

test('searchTree() searching for nested branches', () => {
  const home = fixed('bar')
  const tmp = new Map([['foo', fixed('foo')]])
  home.set('methods', () => { })
  const treeMap = tree.tree(home, tmp)
  const results = tree.searchTree(treeMap, '/foo/bar')

  assert.equal(results.get('name'), 'bar')
  assert.equal(results.get('type'), 'static')
})

test('searchTree() searching with params', () => {
  const r = route(['foo', param('bar')], [GET(() => {})])
  const results = tree.searchTree(r, '/foo/test123')

  assert.equal(results.get('type'), 'param')
  assert.deepEqual(results.get('params'), { bar: 'test123' })
})

test('searchTree() searching with multi-level params', () => {
  const r = route(['foo', param('bar'), param('baz')], [GET(() => { })])
  const results = tree.searchTree(r, '/foo/test123/anotherone')

  assert.equal(results.get('type'), 'param')
  assert.deepEqual(results.get('params'), { bar: 'test123', baz: 'anotherone' })
})

test('searchTree() searching fallback to all', () => {
  const r = route([all()], [GET(() => { })])
  const results = tree.searchTree(r, '/foo')

  assert.equal(results.get('name'), 'all')
  assert.equal(results.get('type'), 'catch-all')
})
