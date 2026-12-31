import { _describe } from './_internals/_describe.js'
import { _hasBody } from './_internals/_hasBody.js'
import { _isMultipart } from './_internals/_isMultipart.js'
import { _mistake } from './_internals/_mistake.js'
import { _readBody } from './_internals/_readBody.js'
import { _readLimit } from './_internals/_readLimit.js'
import { _text } from './_internals/_text.js'

/**
 * @import { Handler, OctorisRequest, Uploaded, UploadOptions } from './types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Entry : [String, String | File]
 * Form : { body : Object, files : Object }
 * Result : { body : Form } | { refusal : Response }
 */

const defaultLimit = 10_000_000

/**
 * Checks if a browser sent this for a file input that was left empty
 * @private
 * @sig isEmptyInput : File -> Boolean
 */
function isEmptyInput (file) {
  return file.name === '' && file.size === 0
}

/**
 * Collects the values for every name in a list. Users pick the names, so the object has no prototype
 * @private
 * @sig collect : Entry[] -> Object
 */
function collect (entries) {
  const lists = Object.create(null)

  for (const [name, value] of entries) {
    lists[name] ??= []
    lists[name].push(value)
  }

  return lists
}

/**
 * Makes fields look the same as in other forms, only a name that was sent more than once has a list
 * @private
 * @sig toFields : Object -> Object
 */
function toFields (lists) {
  const fields = Object.create(null)

  for (const name of Object.keys(lists)) {
    fields[name] = lists[name].length === 1 ? lists[name][0] : lists[name]
  }

  return fields
}

/**
 * Splits a form into its fields and files
 * @private
 * @sig toForm : Entry[] -> Form
 */
function toForm (entries) {
  const texts = entries.filter(([, value]) => typeof value === 'string')
  const files = entries.filter(([, value]) => typeof value !== 'string' && !isEmptyInput(value))

  return { body: toFields(collect(texts)), files: collect(files) }
}

/**
 * Reads the form of a request, or says why that is not possible
 * @private
 * @sig readForm : (IncomingMessage, Number) -> Promise Result
 */
async function readForm (raw, limit) {
  if (!_isMultipart(raw.headers)) {
    return { refusal: _text(415, 'The body has to be multipart/form-data') }
  }

  // The parser for this is part of Node.js, but it can only be reached through a fetch response
  return _readBody(raw, limit, async bytes => {
    const form = await new Response(bytes, { headers: { 'content-type': raw.headers['content-type'] } }).formData()

    return toForm([...form])
  })
}

/**
 * Middleware that reads a form with files, and adds its fields to the request as `body` and its files as `files`
 * There is a list of files for every name, because a user can pick more than one
 * The whole form is kept in memory, so pick a limit that fits what you need
 * @public
 * @category Middleware
 * @sig withUpload : { limit : Number } -> Handler -> Handler
 * @overload
 * @param {UploadOptions} options Options for reading the form
 * @param {Handler<Req & Uploaded>} handler The handler that needs the files
 * @returns {Handler<Req>} A new handler, it answers with a 400, 413 or 415 when the form is not usable
 * @template [Req=OctorisRequest]
 * @example
 * async function savePhoto ({ files }) {
 *   const [photo] = files.photo ?? []
 *
 *   if (!photo) {
 *     return json(400, { error: 'Pick a photo first' })
 *   }
 *
 *   // Never use photo.name as the path, users can put anything in there
 *   await writeFile(`uploads/${randomUUID()}`, photo.stream())
 *
 *   return json(201, { size: photo.size })
 * }
 *
 * POST('/photos', withUpload({ limit: 5_000_000 }, savePhoto))
 */
/**
 * Without a handler it gives back middleware that waits for one
 * @overload
 * @param {UploadOptions} options Options for reading the form
 * @returns {<Req = OctorisRequest>(handler: Handler<Req & Uploaded>) => Handler<Req>} Middleware to wrap handlers with
 */
/** @returns {any} */
export function withUpload (options, handler) {
  const limit = _readLimit({ name: 'withUpload', handler: 'savePhoto', fallback: defaultLimit }, options)

  if (arguments.length < 2) {
    return next => withUpload(options, next)
  }

  if (typeof handler !== 'function') {
    throw _mistake({
      code: 'OCTORIS_INVALID_HANDLER',
      problem: `I need a handler for withUpload, but I got ${_describe(handler)}.`,
      example: 'withUpload({}, savePhoto)'
    })
  }

  return async function uploadHandler (request) {
    // Tests can pass in their own files, and a form can only be read once
    if (!request.raw || 'files' in request) {
      return handler(request)
    }

    if (!_hasBody(request.raw.headers)) {
      return handler({ ...request, ...toForm([]) })
    }

    const { refusal, body: form } = await readForm(request.raw, limit)

    return refusal ?? handler({ ...request, ...form })
  }
}
