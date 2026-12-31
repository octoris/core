import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as octoris from 'octoris'

test('octoris exports the public api', () => {
  assert.deepEqual(Object.keys(octoris).sort(), [
    'DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT', 'TRACE',
    'compose', 'group', 'html', 'json', 'listen', 'parseCookies', 'pickText', 'redirect', 'router', 'send', 'serveStatic', 'toListener',
    'unsafeHtml', 'withBody', 'withCookie', 'withCors', 'withHeaders', 'withSameOrigin', 'withUpload', 'withoutCookie', 'wrap'
  ])
})

test('octoris has no dependencies', async () => {
  const { dependencies } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))

  assert.deepEqual(dependencies ?? {}, {})
})
