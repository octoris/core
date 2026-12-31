import findMyWay from 'find-my-way'
import { GET } from '../lib/routing/routes.js'
import { buildTree, match } from '../lib/routing/tree.js'
import { saveBars } from './chart.js'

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
  root: () => '/',
  static: i => `/static${i % 30}`,
  param: i => `/item${i % 30}/${i}`,
  'two params': i => `/deep${i % 30}/a/${i}/b/${i * 7}`,
  missing: i => `/nope${i}/x`
}

// Real requests keep bringing new strings. Engines can remember the work they did for a
// repeated one, which would make a router look faster than it is.
function makePaths (toPath) {
  return Array.from({ length: 1000 }, (_, i) => Buffer.from(toPath(i)).toString())
}

// Keeping the last result around stops the engine from skipping the work
let last

function time (find, list) {
  const start = process.hrtime.bigint()

  for (let i = 0; i < lookups; i++) {
    last = find(list[i % list.length])
  }

  return Number(process.hrtime.bigint() - start) / lookups
}

function measure (find, list) {
  time(find, list)

  const times = Array.from({ length: rounds }, () => time(find, list)).sort((a, b) => a - b)

  return Math.round(times[Math.floor(rounds / 2)])
}

const groups = Object.entries(cases).map(([title, toPath]) => {
  const list = makePaths(toPath)

  return { title, bars: Object.entries(routers).map(([name, find]) => ({ name, value: measure(find, list) })) }
})

console.log(`Nanoseconds per lookup, ${paths.length} routes`)
console.table(Object.fromEntries(groups.map(({ title, bars }) =>
  [title, Object.fromEntries(bars.map(({ name, value }) => [name, value]))])))

if (last === undefined) {
  throw new Error('Nothing was measured')
}

await saveBars('router', {
  title: `Time to find one of ${paths.length} routes`,
  subtitle: 'Nanoseconds, 1000 of these is 1 µs, lower is better',
  highlight: 'octoris',
  groups
})
