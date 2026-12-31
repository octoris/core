import { finished } from 'node:stream'
import { _text } from '../_internals/_text.js'
import { withHeaders } from '../responses/responses.js'

/**
 * Reads a request into memory, gives back null as soon as it goes over the limit
 * @private
 * @sig readBytes : (IncomingMessage, Number) -> Promise (Buffer | null)
 */
function readBytes (raw, limit) {
  if (Number(raw.headers['content-length'] ?? 0) > limit) {
    return Promise.resolve(null)
  }

  // Listening for events is a lot faster than for await, which matters for small bodies
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0

    function onData (chunk) {
      size += chunk.length

      if (size > limit) {
        // The connection has to stay open, there is still a response to send
        raw.off('data', onData)
        raw.pause()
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

  // Closing the connection stops the rest of the body from being sent
  return bytes
    ? parseBytes(parse, bytes)
    : { refusal: withHeaders({ connection: 'close' }, _text(413, `The body can not be larger than ${limit} bytes`)) }
}
