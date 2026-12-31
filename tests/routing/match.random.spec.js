import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET, POST } from '../../lib/routing/routes.js'
import { buildTree, match } from '../../lib/routing/tree.js'

/**
 * Compares the route tree with a much simpler and slower way to find a route, for a lot
 * of random routes. The seed is fixed, so a failing test can be repeated.
 */

const names = ['a', 'b', 'users']

function makeRandom (seed) {
  let state = seed

  return max => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff

    return Math.floor(state / 0x80000000 * max)
  }
}

// Exact segments win over params, and params win over wildcards, from left to right
function rank (path) {
  return path.split('/').map(part => part === '*' ? '3' : part.startsWith(':') ? '2' : '1').join('')
}

// Checks one route by itself, gives back its params or undefined
function tryRoute ({ path }, parts) {
  const wanted = path.split('/').filter(Boolean)
  const params = {}

  for (const [index, part] of wanted.entries()) {
    if (part === '*') {
      return { ...params, '*': parts.slice(index).join('/') }
    }

    if (index >= parts.length) {
      return undefined
    }

    if (part.startsWith(':')) {
      params[part.slice(1)] = parts[index]
    } else if (part !== parts[index]) {
      return undefined
    }
  }

  return wanted.length === parts.length ? params : undefined
}

function simpleMatch (routes, method, path) {
  const parts = path.split('/').filter(Boolean)
  const found = routes
    .map(route => ({ route, params: tryRoute(route, parts) }))
    .filter(({ params }) => params)
    .sort((one, two) => rank(one.route.path) < rank(two.route.path) ? -1 : 1)
  const best = found.find(({ route }) => route.method === method)

  if (best) {
    return { type: 'found', handler: best.route.handler, params: best.params }
  }

  return { type: found.length ? 'wrongMethod' : 'notFound' }
}

function makePath (random, parts) {
  return `/${Array.from({ length: random(5) }, () => parts[random(parts.length)]).join('/')}`
}

function makeRoutes (random) {
  const routes = new Map()

  for (let i = 0; i < 1 + random(12); i++) {
    const base = makePath(random, [...names, ':'])
    // Params need their own name, the position makes sure of that
    const path = base.split('/').map((part, index) => part === ':' ? `:p${index}` : part).join('/')
    const full = random(4) ? path : `${path === '/' ? '' : path}/*`
    const method = random(3) ? GET : POST
    const route = method(full, () => {})

    routes.set(`${route.method} ${full}`, route)
  }

  return [...routes.values()]
}

test('match() finds the same routes as a simple search', () => {
  const random = makeRandom(42)
  const counts = { found: 0, wrongMethod: 0, notFound: 0 }

  for (let round = 0; round < 3000; round++) {
    const routes = makeRoutes(random)
    const tree = buildTree(routes)

    for (let i = 0; i < 10; i++) {
      const path = makePath(random, [...names, 'other'])
      const method = random(3) ? 'GET' : 'POST'
      const { allow, ...actual } = match(tree, method, path)

      assert.deepEqual(actual, simpleMatch(routes, method, path),
        `${method} ${path} in ${routes.map(route => `${route.method} ${route.path}`).join(', ')}`)
      counts[actual.type]++
    }
  }

  // Makes sure the random routes are not all too easy
  assert.ok(Math.min(...Object.values(counts)) > 1000, JSON.stringify(counts))
})
