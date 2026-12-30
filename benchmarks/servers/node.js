import http from 'node:http'
import { json } from 'node:stream/consumers'

function sendJson (res, status, data) {
  const body = JSON.stringify(data)

  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) })
  res.end(body)
}

// As little code as possible, this is the fastest a node framework could hope to be
async function listener (req, res) {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'content-length': 5 })
    res.end('Hello')
  } else if (req.method === 'GET' && req.url.startsWith('/users/')) {
    sendJson(res, 200, { id: req.url.slice(7) })
  } else if (req.method === 'POST' && req.url === '/users') {
    sendJson(res, 201, await json(req))
  } else {
    sendJson(res, 404, { error: 'Not found' })
  }
}

export function start () {
  return new Promise(resolve => {
    const server = http.createServer(listener)

    server.listen(0, '127.0.0.1', () => resolve(server.address().port))
  })
}
