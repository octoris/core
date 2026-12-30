import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { text } from 'node:stream/consumers'
import { GET, listen, router, serveStatic } from 'octoris'

let base, root, server

// fetch cleans up paths before sending them, this sends exactly what it is given
function get (url, { headers, method } = {}) {
  return new Promise((resolve, reject) => {
    http.request(server.url, { path: url, headers, method }, async res => {
      resolve({ status: res.statusCode, headers: res.headers, body: await text(res) })
    }).on('error', reject).end()
  })
}

before(async () => {
  base = await mkdtemp(path.join(tmpdir(), 'octoris-'))
  root = path.join(base, 'public')

  await mkdir(path.join(root, 'docs'), { recursive: true })
  await mkdir(path.join(root, 'empty'))
  await mkdir(path.join(base, 'public-secret'))
  await Promise.all([
    writeFile(path.join(base, 'secret.txt'), 'SECRET'),
    writeFile(path.join(base, 'public-secret', 'a.txt'), 'SECRET'),
    writeFile(path.join(root, '.env'), 'SECRET'),
    writeFile(path.join(root, 'index.html'), '<h1>Home</h1>'),
    writeFile(path.join(root, 'docs', 'index.html'), '<h1>Docs</h1>'),
    writeFile(path.join(root, 'héllo wörld.txt'), 'héllo'),
    writeFile(path.join(root, 'style.CSS'), 'a{}'),
    writeFile(path.join(root, 'data.unknown'), '?'),
    writeFile(path.join(root, 'empty.txt'), ''),
    writeFile(path.join(root, 'big.txt'), 'x'.repeat(300_000)),
    symlink(path.join(base, 'secret.txt'), path.join(root, 'link-out.txt')),
    symlink(base, path.join(root, 'folder-out')),
    symlink(path.join(root, 'index.html'), path.join(root, 'link-in.html'))
  ])

  server = await listen({ port: 0 }, router([
    GET('/files/*', serveStatic({ root })),
    GET('/dots/*', serveStatic({ root, dotfiles: true, maxAge: 60 })),
    GET('/*', serveStatic({ root }))
  ]))
})

after(async () => {
  await server.close()
  await rm(base, { recursive: true })
})

test('serveStatic() sends files with the right headers', async () => {
  const { status, headers, body } = await get('/files/h%C3%A9llo%20w%C3%B6rld.txt')

  assert.equal(status, 200)
  assert.equal(body, 'héllo')
  assert.equal(headers['content-type'], 'text/plain; charset=utf-8')
  assert.equal(headers['content-length'], '6')
  assert.equal(headers['cache-control'], 'public, max-age=0')
  assert.equal(headers['x-content-type-options'], 'nosniff')
})

test('serveStatic() sends large, empty and unknown files', async () => {
  assert.equal((await get('/files/big.txt')).body.length, 300_000)
  assert.deepEqual([(await get('/files/empty.txt')).status, (await get('/files/empty.txt')).body], [200, ''])
  assert.equal((await get('/files/style.CSS')).headers['content-type'], 'text/css; charset=utf-8')
  assert.equal((await get('/files/data.unknown')).headers['content-type'], 'application/octet-stream')
})

test('serveStatic() never leaves the root folder', async () => {
  const attacks = [
    '../secret.txt', '..%2fsecret.txt', '%2e%2e/secret.txt', '%2e%2e%2fsecret.txt', 'docs/../../secret.txt',
    '..%5csecret.txt', '..\\secret.txt', './../secret.txt', '....//secret.txt', '%252e%252e/secret.txt',
    '../public-secret/a.txt', '/secret.txt', `/${base}/secret.txt`, `%2f${base.slice(1)}/secret.txt`,
    'link-out.txt', 'folder-out/secret.txt', 'secret.txt%00.html', 'index.html%00', 'C:/secret.txt', '..', '../'
  ]

  for (const prefix of ['/files/', '/dots/', '/']) {
    for (const attack of attacks) {
      const { status, body } = await get(prefix + attack)

      assert.equal(status, 404, prefix + attack)
      assert.doesNotMatch(body, /^SECRET/)
    }
  }
})

test('serveStatic() hides dotfiles unless they are asked for', async () => {
  assert.equal((await get('/files/.env')).status, 404)
  assert.equal((await get('/dots/.env')).status, 200)
})

test('serveStatic() follows links that stay inside the root folder', async () => {
  assert.equal((await get('/files/link-in.html')).body, '<h1>Home</h1>')
})

test('serveStatic() answers folders with their index page', async () => {
  assert.equal((await get('/')).body, '<h1>Home</h1>')
  assert.equal((await get('/files/docs/')).body, '<h1>Docs</h1>')
  assert.equal((await get('/files/docs')).headers.location, '/files/docs/')
  assert.equal((await get('/files')).headers.location, '/files/')
  assert.equal((await get('/files/empty/')).status, 404)
})

test('serveStatic() does not redirect to other sites', async () => {
  for (const url of ['//docs', '/%2fdocs', '/\\docs', '/%5cdocs']) {
    assert.equal((await get(url)).status, 404, url)
  }
})

test('serveStatic() answers with a 404 for missing files', async () => {
  for (const url of ['/files/nope', '/files/index.html/nope', '/files/index.html/', `/files/${'a'.repeat(5000)}`]) {
    assert.equal((await get(url)).status, 404, url)
  }
})

test('serveStatic() answers with a 304 when the user has the current file', async () => {
  const { headers } = await get('/dots/index.html')

  assert.equal(headers['cache-control'], 'public, max-age=60')

  for (const fresh of [
    { 'if-none-match': headers.etag },
    { 'if-none-match': `"other", ${headers.etag}` },
    { 'if-modified-since': headers['last-modified'] }
  ]) {
    const { status, body } = await get('/dots/index.html', { headers: fresh })

    assert.deepEqual([status, body], [304, ''])
  }

  for (const stale of [
    { 'if-none-match': '"other"', 'if-modified-since': headers['last-modified'] },
    { 'if-modified-since': 'Thu, 01 Jan 1970 00:00:00 GMT' },
    { 'if-modified-since': 'nonsense' }
  ]) {
    assert.equal((await get('/dots/index.html', { headers: stale })).status, 200)
  }
})

test('serveStatic() answers HEAD with the size of the file', async () => {
  const { status, headers, body } = await get('/files/big.txt', { method: 'HEAD' })

  assert.deepEqual([status, headers['content-length'], body], [200, '300000', ''])
})

test('serveStatic() throws early when used wrong', async () => {
  assert.throws(() => serveStatic(), { name: 'TypeError', message: /needs a root folder/ })
  assert.throws(() => serveStatic({ root: path.join(root, 'nope') }), { code: 'ENOENT' })
  assert.throws(() => serveStatic({ root: path.join(root, 'index.html') }), { message: /not a folder/ })
  assert.throws(() => serveStatic({ root, maxAge: '1d' }), { message: /whole number of seconds/ })
  await assert.rejects(serveStatic({ root })({ path: '/a', params: {} }), { message: /ends in \*/ })
})
