import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import autocannon from 'autocannon'

const names = ['node', 'octoris', 'fastify']
const rounds = 3
const seconds = 2
const user = JSON.stringify({ name: 'jim', email: 'jim@example.com', tags: ['a', 'b', 'c'] })

const cases = [
  { title: 'GET / (text)', path: '/', status: 200, body: 'Hello' },
  { title: 'GET /users/:id (json)', path: '/users/42', status: 200, body: '{"id":"42"}' },
  {
    title: 'POST /users (json)',
    path: '/users',
    status: 201,
    body: user,
    request: { method: 'POST', body: user, headers: { 'content-type': 'application/json' } }
  }
]

async function startServer (name) {
  const child = fork(new URL('child.js', import.meta.url), [name])
  const [{ port }] = await once(child, 'message')

  return { name, child, url: `http://127.0.0.1:${port}` }
}

// The numbers only mean something when every server gives the same answer
async function check ({ name, url }, { title, path, status, body, request }) {
  const res = await fetch(url + path, request)

  assert.deepEqual([res.status, await res.text()], [status, body], `${name} gives a wrong answer for ${title}`)
}

async function readCpu ({ child }) {
  child.send('cpu')

  const [{ cpu }] = await once(child, 'message')

  return cpu
}

async function measure (server, { path, request }, duration) {
  const before = await readCpu(server)
  const result = await autocannon({ url: server.url + path, connections: 50, workers: 2, duration, ...request })
  const cpu = await readCpu(server) - before
  const total = result['2xx']

  assert.equal(result.errors + result.non2xx, 0, `${server.name} had failing requests`)

  return { perSecond: total / result.duration, cpu: cpu / total }
}

function median (list) {
  return list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)]
}

function spread (list) {
  return `${Math.min(...list).toFixed(1)} - ${Math.max(...list).toFixed(1)}`
}

// Pick cases by a part of their title, like: npm run requests -- post
const wanted = (process.argv[2] ?? '').toLowerCase()
const picked = cases.filter(({ title }) => title.toLowerCase().includes(wanted))

if (!picked.length) {
  throw new Error(`No case matches "${wanted}", pick from: ${cases.map(({ title }) => title).join(', ')}`)
}

const servers = await Promise.all(names.map(startServer))

try {
  for (const item of picked) {
    const results = new Map(names.map(name => [name, []]))

    for (const server of servers) {
      await check(server, item)
      await measure(server, item, 1)
    }

    // Taking turns keeps a busy moment on the computer from hurting just one server
    for (let round = 0; round < rounds; round++) {
      for (const server of servers) {
        results.get(server.name).push(await measure(server, item, seconds))
      }
    }

    console.log(`\n${item.title}`)
    console.table(Object.fromEntries(names.map(name => {
      const cpu = results.get(name).map(result => result.cpu)

      return [name, {
        'requests/second': Math.round(median(results.get(name).map(result => result.perSecond))),
        'cpu per request (µs)': Number(median(cpu).toFixed(1)),
        'lowest - highest': spread(cpu)
      }]
    })))
  }
} finally {
  servers.forEach(({ child }) => child.kill())
}
