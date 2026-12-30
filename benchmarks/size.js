import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { saveBars } from './chart.js'

const run = promisify(execFile)
const root = path.join(import.meta.dirname, '..')
const { dependencies } = JSON.parse(await readFile(new URL('package.json', import.meta.url), 'utf8'))

// What each server in the servers folder needs, so all of them can do the same
const frameworks = {
  fastify: ['fastify'],
  hono: ['hono', '@hono/node-server'],
  koa: ['koa', '@koa/router', '@koa/bodyparser'],
  express: ['express'],
  hapi: ['@hapi/hapi']
}

// Packs octoris the way it would be published, and gives back the location of that file
async function packOctoris (folder) {
  await run('npm', ['pack', '--pack-destination', folder], { cwd: root })

  const file = (await readdir(folder)).find(name => name.endsWith('.tgz'))

  return path.join(folder, file)
}

async function readSize (folder) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true })
  const files = entries.filter(entry => entry.isFile() && entry.name !== '.package-lock.json')
  const sizes = await Promise.all(files.map(async file => (await stat(path.join(file.parentPath, file.name))).size))

  return sizes.reduce((sum, size) => sum + size, 0)
}

// Installs packages in an empty project, and measures everything that ends up in there
async function measure (folder, packages) {
  const modules = path.join(folder, 'node_modules')

  await mkdir(folder)
  await writeFile(path.join(folder, 'package.json'), '{}')
  await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', ...packages], { cwd: folder })

  const lock = JSON.parse(await readFile(path.join(modules, '.package-lock.json'), 'utf8'))

  return { size: Math.round(await readSize(modules) / 1000), packages: Object.keys(lock.packages).length }
}

function toBars (results, key) {
  return results.map(result => ({ name: result.name, value: result[key] })).sort((a, b) => a.value - b.value)
}

const folder = await mkdtemp(path.join(tmpdir(), 'octoris-size-'))
const results = []

try {
  results.push({ name: 'octoris', ...await measure(path.join(folder, 'octoris'), [await packOctoris(folder)]) })

  for (const [name, packages] of Object.entries(frameworks)) {
    const versions = packages.map(item => `${item}@${dependencies[item]}`)

    results.push({ name, ...await measure(path.join(folder, name), versions) })
  }
} finally {
  await rm(folder, { recursive: true })
}

console.log('Size after installing')
console.table(Object.fromEntries(results.map(({ name, size, packages }) => [name, { 'size (kB)': size, packages }])))

await saveBars('size', {
  title: 'What gets installed',
  subtitle: 'Everything npm install adds, lower is better',
  highlight: 'octoris',
  hasOwnScales: true,
  groups: [
    { title: 'Size on disk (kB)', bars: toBars(results, 'size') },
    { title: 'Number of packages', bars: toBars(results, 'packages') }
  ]
})
