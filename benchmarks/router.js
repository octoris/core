import findMyWay from 'find-my-way'
import { GET } from '../lib/routes.js'
import { buildTree, match } from '../lib/tree.js'

const lookups = 500_000
const rounds = 7

function handler () {}

const paths = ['/', ...Array.from({ length: 30 }, (_, i) =>
  [`/static${i}`, `/item${i}/:id`, `/deep${i}/a/:x/b/:y`]).flat()]
const tree = buildTree(paths.map(path => GET(path, handler)))
const other = findMyWay()

paths.forEach(path => other.on('GET', path, handler))

const routers = {
  octoris: path => match(tree, 'GET', path),
  'find-my-way': path => other.find('GET', path)
}

const cases = {
  root: '/',
  static: '/static15',
  param: '/item15/42',
  'two params': '/deep15/a/1/b/2',
  missing: '/nope/x'
}

// Keeping the last result around stops the engine from skipping the work
let last

function time (find, path) {
  const start = process.hrtime.bigint()

  for (let i = 0; i < lookups; i++) {
    last = find(path)
  }

  return Number(process.hrtime.bigint() - start) / lookups
}

function measure (find, path) {
  time(find, path)

  const times = Array.from({ length: rounds }, () => time(find, path)).sort((a, b) => a - b)

  return Math.round(times[Math.floor(rounds / 2)])
}

console.log(`Nanoseconds per lookup, ${paths.length} routes`)
console.table(Object.fromEntries(Object.entries(cases).map(([title, path]) =>
  [title, Object.fromEntries(Object.entries(routers).map(([name, find]) => [name, measure(find, path)]))])))

if (last === undefined) {
  throw new Error('Nothing was measured')
}
