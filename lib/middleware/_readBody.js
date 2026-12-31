import { finished } from 'node:stream'
import { _text } from '../_internals/_text.js'

// How much of a body that is too large gets thrown away before the connection is cut
const maxSkipped = 50_000_000
const maxSkipTime = 30_000

/**
 * Throws away the rest of a body that is too large. Many programs only look at the answer after sending
 * everything, so closing the connection right away would hide it from them.
 * It does stop at some point, or an upload that never ends would go on forever.
 * @private
 * @sig skipRest : IncomingMessage -> undefined
 */
function skipRest (raw) {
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
}

/**
 * Reads a request into memory, gives back null as soon as it goes over the limit
 * @private
 * @sig readBytes : (IncomingMessage, Number) -> Promise (Buffer | null)
 */
function readBytes (raw, limit) {
  if (Number(raw.headers['content-length'] ?? 0) > limit) {
    skipRest(raw)

    return Promise.resolve(null)
  }

  // Listening for events is a lot faster than for await, which matters for small bodies
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0

    function onData (chunk) {
      size += chunk.length

      if (size > limit) {
        // Nobody needs these anymore, and skipping the rest can take a while
        chunks.length = 0
        raw.off('data', onData)
        skipRest(raw)
        resolve(null)
      } else {
        chunks.push(chunk)
      }
    }

    // Also covers users that leave early, and bodies that something else already read
    finished(raw, { writable: false }, error => error ? reject(error) : resolve(Buffer.concat(chunks)))
    raw.on('data', onData)
  })
}

/**
 * Parses the bytes of a body
 * @private
 * @sig parseBytes : (Buffer -> a | Promise a, Buffer) -> Promise Result
 */
async function parseBytes (parse, bytes) {
  try {
    return { body: await parse(bytes), bytes }
  } catch {
    return { refusal: _text(400, 'The body could not be read') }
  }
}

/**
 * Reads and parses the body of a request, or gives back the answer for a body that is not usable.
 * Result : { body : a, bytes : Buffer } | { refusal : Response }
 * @private
 * @sig _readBody : (IncomingMessage, Number, Buffer -> a | Promise a) -> Promise Result
 */
export async function _readBody (raw, limit, parse) {
  if ((raw.headers['content-encoding'] ?? 'identity') !== 'identity') {
    return { refusal: _text(415, 'Compressed bodies are not supported') }
  }

  const bytes = await readBytes(raw, limit)

  return bytes
    ? parseBytes(parse, bytes)
    : { refusal: _text(413, `The body can not be larger than ${limit} bytes`) }
}
