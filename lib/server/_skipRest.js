import { finished } from 'node:stream'

// How much of a body nobody reads gets thrown away before the connection is cut
const maxSkipped = 50_000_000
const maxSkipTime = 30_000

/**
 * Checks if something is still reading a request, a handler can answer first and read the rest later
 * @private
 * @sig isBeingRead : IncomingMessage -> Boolean
 */
function isBeingRead (raw) {
  return raw.listenerCount('data') > 0 || raw.listenerCount('readable') > 0
}

/**
 * Throws away what is left of a body after the answer was sent
 * Some programs only look at the answer after sending everything,
 * so closing the connection right away would hide it from them
 * It does stop at some point, or an upload that never ends would go on forever
 * @private
 * @sig _skipRest : IncomingMessage -> undefined
 */
export function _skipRest (raw) {
  if (raw.readableEnded || raw.destroyed || isBeingRead(raw)) {
    return
  }

  // Node does not say when a user leaves after getting the answer, so this can not keep the process open
  const timer = setTimeout(() => raw.destroy(), maxSkipTime).unref()
  let size = 0

  finished(raw, { writable: false }, () => clearTimeout(timer))
  raw.on('data', chunk => {
    size += chunk.length

    if (size > maxSkipped) {
      raw.destroy()
    }
  })

  // Without a read, Node thinks nobody wants the body and hides it from the listener above
  raw.read()
  raw.resume()
}
