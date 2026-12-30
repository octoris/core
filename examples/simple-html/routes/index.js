import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { GET, router, send, withHeaders } from '../../../lib/index.js'

const OK = send(200)

async function page (name) {
  return OK(await readFile(path.join(import.meta.dirname, 'pages', name), 'utf8'))
}

function home () {
  return page('home.html')
}

function about () {
  return page('about.html')
}

// Middleware takes a handler and gives back a new one
function withCoolHeader (handler) {
  return async request => withHeaders({ 'X-Cool': 'kid' }, await handler(request))
}

export default router([
  GET('/home', withCoolHeader(home)),
  GET('/about', about)
])
