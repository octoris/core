import { parse } from 'node:querystring'
import { finished } from 'node:stream'
import { _curry2 } from './_internals/_curry2.js'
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
 * Options : { limit : Number, keepBytes : Boolean }
 * Result : { body : a, bytes : Buffer } | { refusal : Response }
 */

const defaultLimit = 1_000_000
const charsets = ['utf-8', 'utf8', 'us-ascii']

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
 * Checks if a request already has what the handler needs. Tests can pass in their own body,
 * a body can only be read once, and files are left for a package that can read them.
 * @private
 * @sig isLeftAlone : Request -> Boolean
 */
function isLeftAlone (request) {
  const { raw } = request

  return !raw || 'body' in request ||
    (hasBody(raw.headers) && /^\s*multipart\/form-data\s*(?:;|$)/i.test(raw.headers['content-type']))
}

/**
 * Gives back an answer for a body that can not be read, before reading any of it
 * @private
 * @sig refuse : (Headers, Parser | undefined, String) -> Response | undefined
 */
function refuse (headers, parser, charset) {
  if (!parser || !charsets.includes(charset)) {
    return _text(415, 'The content type of the body is not supported')
  }

  return (headers['content-encoding'] ?? 'identity') === 'identity'
    ? undefined
    : _text(415, 'Compressed bodies are not supported')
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
 * Parses the bytes of a body
 * @private
 * @sig parseBytes : (Parser, Buffer) -> Result
 */
function parseBytes (parser, bytes) {
  try {
    return { body: parser(utf8.decode(bytes)), bytes }
  } catch {
    return { refusal: _text(400, 'The body could not be read') }
  }
}

/**
 * Reads the body of a request, or says why that is not possible
 * @private
 * @sig readBody : (IncomingMessage, Number) -> Promise Result
 */
async function readBody (raw, limit) {
  const { type, charset } = readContentType(raw.headers['content-type'] ?? '')
  const parser = findParser(type)
  const refusal = refuse(raw.headers, parser, charset)

  if (refusal) {
    return { refusal }
  }

  const bytes = await readBytes(raw, limit)

  // Closing the connection stops the rest of the body from being sent
  return bytes
    ? parseBytes(parser, bytes)
    : { refusal: withHeaders({ connection: 'close' }, _text(413, `The body can not be larger than ${limit} bytes`)) }
}

/**
 * Reads the options, throws when they are not usable
 * @private
 * @sig readOptions : Object -> Options
 */
function readOptions (options) {
  if (options === null || typeof options !== 'object') {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need an object with options for withBody, but I got ${_describe(options)}.`,
      example: 'withBody({}, createUser)',
      hint: typeof options === 'function' ? 'The options come first, use {} when you do not need any.' : undefined
    })
  }

  const { limit = defaultLimit, keepBytes = false } = options

  if (!Number.isInteger(limit) || limit < 1) {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need a whole number of bytes for the limit of withBody, but I got ${_describe(limit)}.`,
      example: 'withBody({ limit: 1_000_000 }, createUser)',
      hint: 'A million bytes is 1 MB.'
    })
  }

  if (typeof keepBytes !== 'boolean') {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `The option keepBytes of withBody has to be true or false, but I got ${_describe(keepBytes)}.`,
      example: 'withBody({ keepBytes: true }, handleWebhook)'
    })
  }

  return { limit, keepBytes }
}

/**
 * Throws when a handler needs the bytes, but another withBody already read the body without keeping them
 * @private
 * @sig checkBytes : Request -> undefined
 */
function checkBytes (request) {
  if (request.raw && 'body' in request && !('bytes' in request)) {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `The body of ${request.method} ${request.path} was already read by another withBody, and that one did not keep the bytes.`,
      example: 'listen({ port: 3000 }, withBody({ keepBytes: true }, app))',
      hint: 'A body can only be read once. Add keepBytes to the first one like this, or only use withBody on your routes.'
    })
  }
}

/**
 * Middleware that reads the request body and adds it to the request as `body`
 * Supports json, url encoded forms and plain text, picked by the content type
 * The body is undefined when nothing was sent, and multipart requests are left alone
 * With keepBytes the request also gets `bytes`, exactly what was sent, to check a signature
 * @public
 * @category Middleware
 * @sig withBody : { limit : Number, keepBytes : Boolean } -> Handler -> Handler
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
  const { limit, keepBytes } = readOptions(options)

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

  // Leaves out the bytes unless they are needed, so they do not stay in memory
  const pick = keepBytes ? ({ body, bytes }) => ({ body, bytes }) : ({ body }) => ({ body })

  return async function bodyHandler (request) {
    if (keepBytes) {
      checkBytes(request)
    }

    if (isLeftAlone(request)) {
      return handler(request)
    }

    if (!hasBody(request.raw.headers)) {
      return handler({ ...request, ...pick({ body: undefined, bytes: Buffer.alloc(0) }) })
    }

    const result = await readBody(request.raw, limit)

    return result.refusal ?? handler({ ...request, ...pick(result) })
  }
}

/**
 * Picks fields from a body or query as text. A user can leave out a field, send it twice or send something else,
 * all of those are an empty string here
 * @public
 * @function
 * @type {{ <const Name extends string>(names: readonly Name[], data: unknown): Record<Name, string>, <const Name extends string>(names: readonly Name[]): (data: unknown) => Record<Name, string> }}
 * @category Requests
 * @sig pickText : String[] -> a -> Object
 * @param {string[]} names The names of the fields you want, anything else is left out
 * @param {any} data A body, a query, or any other data from a user
 * @returns {object} An object with a string for every name
 * @example
 * const { title, text } = pickText(['title', 'text'], body)
 */
export const pickText = _curry2(function pickText (names, data) {
  if (!Array.isArray(names) || names.some(name => typeof name !== 'string')) {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need a list with the names of fields for pickText, but I got ${_describe(names)}.`,
      example: 'pickText([\'title\', \'text\'], body)',
      hint: 'The names come first, and then the data.'
    })
  }

  return Object.fromEntries(names.map(name => [name, typeof data?.[name] === 'string' ? data[name] : '']))
})
