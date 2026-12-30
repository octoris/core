import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as router from '../lib/router/index.js'
import { GET } from '../lib/methods/index.js'
import { send } from '../lib/response/index.js'

const homeMethods = GET(ctx => send(200, ctx))
const aboutMethods = GET(() => Promise.resolve(() => true))
const aboutMiddleware = [() => true]
const home = router.route([router.fixed('home')], [homeMethods])
const about = router.route([router.fixed('about')], [aboutMethods], aboutMiddleware)

const req = {
  url: 'http://example.com/home?q=foobar',
  method: 'GET'
}

function mockResponse (finished = false) {
  return {
    finished,
    writeHead (status, headers) {
      this.status = status
      this.contentType = headers
    },

    end (data) {
      this.finished = true
      this.body = data

      return data
    }
  }
}

test('router.param(p)', () => {
  const data = router.param('foo')

  assert.deepEqual(data, new Map([['name', 'foo'], ['type', 'param']]))
})

test('router.fixed(uri)', () => {
  const data = router.fixed('foo')

  assert.deepEqual(data, new Map([['name', 'foo'], ['type', 'static']]))
})

test('router.all()', () => {
  const data = router.all()

  assert.deepEqual(data, new Map([['name', 'all'], ['type', 'catch-all']]))
})

test('router.route(routePath, methods, middleware)', () => {
  const strMethods = GET(() => true)
  const str = router.route(['string'], [strMethods])

  assert.deepEqual(home, new Map([
    ['home', new Map([
      ['name', 'home'],
      ['type', 'static'],
      ['methods', homeMethods],
      ['middleware', []]
    ])]
  ]))
  assert.deepEqual(about, new Map([
    ['about', new Map([
      ['name', 'about'],
      ['type', 'static'],
      ['methods', aboutMethods],
      ['middleware', aboutMiddleware]
    ])]
  ]))
  assert.deepEqual(str, new Map([
    ['string', new Map([
      ['name', 'string'],
      ['type', 'static'],
      ['methods', strMethods],
      ['middleware', []]
    ])]
  ]))
})

test('router.concatRoutes(root, routes)', () => {
  const result = router.concatRoutes([home], [about])

  assert.deepEqual(result, new Map([
    ['home', new Map([
      ['name', 'home'],
      ['type', 'static'],
      ['methods', homeMethods],
      ['middleware', []],
      ['about', new Map([
        ['name', 'about'],
        ['type', 'static'],
        ['methods', aboutMethods],
        ['middleware', aboutMiddleware]
      ])]
    ])]
  ]))
  assert.deepEqual(result.get('home').get('about'), new Map([
    ['name', 'about'],
    ['type', 'static'],
    ['methods', aboutMethods],
    ['middleware', aboutMiddleware]
  ]))
})

test('router.composeRoutes(opts, routes, mw) Initialization', () => {
  const results = router.composeRoutes({ logger: true }, [home, about])
  const resultsNoLogger = router.composeRoutes({ logger: false }, [home])
  const resultsCustomLogger = router.composeRoutes({ logger: { name: 'test' } }, [about], [() => true])

  assert.equal(typeof results, 'function')
  assert.equal(typeof resultsNoLogger, 'function')
  assert.equal(typeof resultsCustomLogger, 'function')
})

test('router.composeRoutes(opts, routes, mw) Functionality', async () => {
  const listener = router.composeRoutes({ logger: false }, [home, about])
  const ctx = await listener(req, mockResponse())

  assert.deepEqual(ctx.response.headers, {})
  assert.equal(typeof ctx.response.setHeaders, 'function')
  ctx.response.setHeaders({ foo: 'bar' })
  assert.deepEqual(ctx.response.headers, { foo: 'bar' })
  assert.equal(ctx.search, 'q=foobar')
  assert.equal(ctx.query.q, 'foobar')
})

test('router.composeRoutes(opts, routes, mw) already finished', async () => {
  const listener = router.composeRoutes({ logger: false }, [home, about])
  const ctx = await listener(req, mockResponse(true))

  assert.equal(ctx, undefined)
})

test('router.composeRoutes(opts, routes, mw) route not found', async () => {
  const listener = router.composeRoutes({ logger: true }, [about])
  const res = mockResponse()
  const body = await listener(req, res)

  assert.equal(res.status, 404)
  assert.equal(body, 'Unable to find http://example.com/home?q=foobar')
})

test('router.composeRoutes(opts, routes, mw) error handling', async () => {
  const listener = router.composeRoutes({ logger: false }, [home, about], [() => true])
  const res = mockResponse()

  await listener(req, res)

  assert.equal(res.status, 500)
  assert.equal(res.body, 'Something borked Jim!')
})
