/**
 * @import { Server } from 'node:http'
 */

const defaultTimeout = 10_000

/**
 * Makes a function that stops a server without cutting off running requests
 *
 * Node waits for every connection when it closes a server, also the ones that are not
 * doing anything, so this keeps track of which connections are still needed
 * @private
 * @sig makeClose : Server -> { timeout : Number } -> Promise undefined
 * @param {Server} server
 * @returns {(options?: { timeout?: number }) => Promise<void>}
 */
export function makeClose (server) {
  const sockets = new Set()
  const responses = new Set()
  let closing = null

  function isBusy (socket) {
    return [...responses].some(res => res.req.socket === socket)
  }

  // Tells the user not to send another request over this connection
  function askToClose (res) {
    if (!res.headersSent) {
      res.setHeader('connection', 'close')
    }
  }

  server.on('connection', socket => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })

  server.prependListener('request', (raw, res) => {
    responses.add(res)

    if (closing) {
      askToClose(res)
    }

    res.once('close', () => {
      responses.delete(res)

      if (closing && !isBusy(raw.socket)) {
        raw.socket.destroySoon()
      }
    })
  })

  /** @returns {Promise<void>} */
  function stop (timeout) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => server.closeAllConnections(), timeout)

      server.close(error => {
        clearTimeout(timer)

        return error ? reject(error) : resolve()
      })

      // A connection can have more requests waiting, only the last response may close it
      const last = new Map([...responses].map(res => [res.req.socket, res]))

      last.forEach(askToClose)
      sockets.forEach(socket => isBusy(socket) || socket.destroy())
    })
  }

  return function close ({ timeout = defaultTimeout } = {}) {
    closing ??= stop(timeout)

    return closing
  }
}
