import { parse } from 'node:querystring'
import { finished } from 'node:stream'
import { _describe } from './_internals/_describe.js'
import { _mistake } from './_internals/_mistake.js'
import { _text } from './_internals/_text.js'
import { withHeaders } from './responses.js'

/**
 * @import { BodyOptions, Handler, OctorisRequest } from './types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Parser : String -> a
 * Middleware : Handler -> Handler
 */

const defaultLimit = 1_000_000

// Throws on bytes that are not valid utf-8, instead of quietly replacing them
const utf8 = new TextDecoder('utf-8', { fatal: true })

/**
 * Parses a form, node stops at 1000 fields by default which would quietly lose data.
 * The size limit already keeps forms from getting too large.
 * @private
 * @sig parseForm : String -> Object
 */
function parseForm (text) {
  return parse(text, '&', '=', { maxKeys: 0 })
}

/**
 * Finds the parser for a content type, gives back undefined when there is none
 * @private
 * @sig findParser : String -> Parser | undefined
 */
function findParser (type) {
  if (type === 'application/json' || type.endsWith('+json')) {
    return JSON.parse
  }

  if (type === 'application/x-www-form-urlencoded') {
    return parseForm
  }

  return type === 'text/plain' ? String : undefined
}

/**
 * Splits a content type header into its type and charset
 * @private
 * @sig readContentType : String -> { type : String, charset : String }
 */
function readContentType (header) {
  const [type, ...options] = header.toLowerCase().split(';').map(part => part.trim())
  const charset = options.find(option => option.startsWith('charset='))

  return { type, charset: charset ? charset.slice(8).replaceAll('"', '') : 'utf-8' }
}

/**
 * Checks if a request came with a body
 * @private
 * @sig hasBody : Headers -> Boolean
 */
function hasBody (headers) {
  return headers['transfer-encoding'] !== undefined || Number(headers['content-length'] ?? 0) > 0
}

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
 * Parses the bytes of a body, the result says if it worked
 * @private
 * @sig parseBytes : (Parser, Buffer) -> { ok : Boolean, body : a }
 */
function parseBytes (parser, bytes) {
  try {
    return { ok: true, body: parser(utf8.decode(bytes)) }
  } catch {
    return { ok: false }
  }
}

/**
 * Finds the body limit in the options, throws when they are not usable
 * @private
 * @sig findLimit : { limit : Number } -> Number
 */
function findLimit (options) {
  if (options === null || typeof options !== 'object') {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need an object with options for withBody, but I got ${_describe(options)}.`,
      example: 'withBody({}, createUser)',
      hint: typeof options === 'function' ? 'The options come first, use {} when you do not need any.' : undefined
    })
  }

  const { limit = defaultLimit } = options

  if (!Number.isInteger(limit) || limit < 1) {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need a whole number of bytes for the limit of withBody, but I got ${_describe(limit)}.`,
      example: 'withBody({ limit: 1_000_000 }, createUser)',
      hint: 'A million bytes is 1 MB.'
    })
  }

  return limit
}

/**
 * Middleware that reads the request body and adds it to the request as `body`
 * Supports json, url encoded forms and plain text, picked by the content type
 * The body is undefined when nothing was sent, and multipart requests are left alone
 * @public
 * @category Middleware
 * @sig withBody : { limit : Number } -> Handler -> Handler
 * @overload
 * @param {BodyOptions} options Options for reading the body
 * @param {Handler<Req>} handler The handler that needs the body
 * @returns {Handler<Req>} A new handler, it answers with a 400, 413 or 415 when the body is not usable
 * @template [Req=OctorisRequest]
 * @example
 * function createUser ({ body }) {
 *   return json(201, { name: body.name })
 * }
 *
 * POST('/users', withBody({ limit: 10_000 }, createUser))
 */
/**
 * Without a handler it gives back middleware that waits for one
 * @overload
 * @param {BodyOptions} options Options for reading the body
 * @returns {<Req = OctorisRequest>(handler: Handler<Req>) => Handler<Req>} Middleware to wrap handlers with
 */
/** @returns {any} */
export function withBody (options, handler) {
  const limit = findLimit(options)

  if (arguments.length < 2) {
    return next => withBody(options, next)
  }

  if (typeof handler !== 'function') {
    throw _mistake({
      code: 'OCTORIS_INVALID_HANDLER',
      problem: `I need a handler for withBody, but I got ${_describe(handler)}.`,
      example: 'withBody({}, createUser)'
    })
  }

  return async function bodyHandler (request) {
    const { raw } = request

    // Tests can pass in their own body, and a body can only be read once
    if (!raw || 'body' in request) {
      return handler(request)
    }

    if (!hasBody(raw.headers)) {
      return handler({ ...request, body: undefined })
    }

    const { type, charset } = readContentType(raw.headers['content-type'] ?? '')

    if (type === 'multipart/form-data') {
      return handler(request)
    }

    const parser = findParser(type)

    if (!parser || !['utf-8', 'utf8', 'us-ascii'].includes(charset)) {
      return _text(415, 'The content type of the body is not supported')
    }

    if ((raw.headers['content-encoding'] ?? 'identity') !== 'identity') {
      return _text(415, 'Compressed bodies are not supported')
    }

    const bytes = await readBytes(raw, limit)

    if (!bytes) {
      // Closing the connection stops the rest of the body from being sent
      return withHeaders({ connection: 'close' }, _text(413, `The body can not be larger than ${limit} bytes`))
    }

    const { ok, body } = parseBytes(parser, bytes)

    return ok ? handler({ ...request, body }) : _text(400, 'The body could not be read')
  }
}
