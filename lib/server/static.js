import { realpathSync, statSync } from 'node:fs'
import { open, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { _describe } from '../_internals/_describe.js'
import { _mistake } from '../_internals/_mistake.js'
import { _text } from '../_internals/_text.js'
import { redirect, withHeaders } from '../responses/responses.js'

/**
 * @import { Handler, StaticOptions } from '../types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Options : { root : String, maxAge : Number, dotfiles : Boolean }
 * File : { file : String, stats : Stats }
 *
 * Range :
 *   { type : 'all', start : Number, end : Number }
 *   | { type : 'part', start : Number, end : Number }
 *   | { type : 'outside' }
 */

const contentTypes = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.gif': 'image/gif',
  '.htm': 'text/html; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.md': 'text/markdown; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.ogg': 'audio/ogg',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webm': 'video/webm',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.zip': 'application/zip'
}

// What the file system says when a path does not lead to anything
const missingCodes = ['ENOENT', 'ENOTDIR', 'ENAMETOOLONG', 'ELOOP']

/**
 * Finds the real location of the root folder, throws when there is no such folder
 * @private
 * @sig findRoot : String -> String
 */
function findRoot (root) {
  if (typeof root !== 'string' || root === '') {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need a root folder for serveStatic, but I got ${_describe(root)}.`,
      example: 'serveStatic({ root: \'public\' })'
    })
  }

  const stats = statSync(root, { throwIfNoEntry: false })

  if (!stats?.isDirectory()) {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `The root for serveStatic ${stats ? 'is not a folder' : 'does not exist'}: ${path.resolve(root)}`,
      example: 'serveStatic({ root: path.join(import.meta.dirname, \'public\') })',
      hint: 'A relative root starts from the folder you run node in, which is not always the folder of your file.'
    })
  }

  return realpathSync(root)
}

/**
 * Checks that a path only goes down into folders and does not ask for hidden files
 * @private
 * @sig isSafe : (String, Boolean) -> Boolean
 */
function isSafe (wanted, dotfiles) {
  return wanted === '' || wanted.split('/').every(part =>
    part !== '' && part !== '.' && part !== '..' &&
    !/[\\:\0]/.test(part) &&
    (dotfiles || !part.startsWith('.')))
}

/**
 * Looks up a file or folder, gives back null when it is missing or when a link leads
 * out of the root folder
 * @private
 * @sig lookUp : (String, String) -> Promise (File | null)
 */
async function lookUp (root, wanted) {
  try {
    const file = await realpath(path.join(root, wanted))
    const inside = path.relative(root, file)

    if (inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) {
      return null
    }

    return { file, stats: await stat(file) }
  } catch (error) {
    if (missingCodes.includes(error.code)) {
      return null
    }

    throw error
  }
}

/**
 * Checks if the user already has the current version of a file
 * @private
 * @sig isFresh : (Headers, String, Date) -> Boolean
 */
function isFresh (headers, etag, modified) {
  const tags = headers['if-none-match']

  if (tags !== undefined) {
    return tags.split(',').map(tag => tag.trim()).some(tag => tag === '*' || tag === etag)
  }

  // The header only has whole seconds
  return Math.floor(modified.getTime() / 1000) * 1000 <= Date.parse(headers['if-modified-since'])
}

/**
 * Checks if the part a user already has is from an older version, then it needs the whole file again
 * @private
 * @sig isOutdated : (Headers, Date) -> Boolean
 */
function isOutdated (headers, modified) {
  const condition = headers['if-range']

  return condition !== undefined && condition !== modified.toUTCString()
}

/**
 * Reads which part of a file the user asked for. Asking for several parts
 * at once is rare, that gives back undefined like anything else that is not a part.
 * @private
 * @sig readRange : (String | undefined, Number) -> { start : Number, end : Number } | undefined
 */
function readRange (header = '', size) {
  // Without a start it asks for the end of the file, bytes=-500 is the last 500 bytes
  const [, last] = /^bytes=-(\d+)$/.exec(header) ?? []

  if (last) {
    return { start: Math.max(size - Number(last), 0), end: Infinity }
  }

  const [, start, end] = /^bytes=(\d+)-(\d*)$/.exec(header) ?? []

  return start ? { start: Number(start), end: Number(end || Infinity) } : undefined
}

/**
 * Works out which part of a file to send, start and end are both included
 * @private
 * @sig findRange : (Headers, Stats) -> Range
 * @returns {{ type: 'all' | 'part' | 'outside', start?: number, end?: number }}
 */
function findRange (headers, { size, mtime }) {
  const asked = readRange(headers.range, size)

  if (!asked || asked.end < asked.start || size === 0 || isOutdated(headers, mtime)) {
    return { type: 'all', start: 0, end: size - 1 }
  }

  return asked.start < size
    ? { type: 'part', start: asked.start, end: Math.min(asked.end, size - 1) }
    : { type: 'outside' }
}

/**
 * Describes the headers that let a browser keep a file
 * @private
 * @sig cachingHeaders : (Stats, Number) -> Headers
 */
function cachingHeaders ({ size, mtime, mtimeMs }, maxAge) {
  return {
    etag: `W/"${size.toString(16)}-${Math.floor(mtimeMs).toString(16)}"`,
    'last-modified': mtime.toUTCString(),
    'cache-control': `public, max-age=${maxAge}`
  }
}

/**
 * Describes the response for a file or a part of it, without its body
 * @private
 * @sig describeFile : (File, Range) -> Response
 */
function describeFile ({ file, stats }, { type, start, end }) {
  const headers = {
    'accept-ranges': 'bytes',
    'content-type': contentTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': end - start + 1,
    'x-content-type-options': 'nosniff'
  }

  return type === 'part'
    ? { status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${stats.size}` }, body: '' }
    : { status: 200, headers, body: '' }
}

/**
 * Opens a file to send it. Doing that before the response starts means a file that can not be
 * read is a normal error.
 * @private
 * @sig openFile : (String, Range) -> Promise Readable
 */
async function openFile (file, { start, end }) {
  const handle = await open(file)

  // A file that is still growing would not match the content length without an end
  return handle.createReadStream({ start, end })
}

/**
 * Sends a file, or the part that was asked for
 * @private
 * @sig sendRange : (String, File, Range) -> Promise Response
 */
async function sendRange (method, found, range) {
  if (range.type === 'outside') {
    return withHeaders({ 'content-range': `bytes */${found.stats.size}` }, _text(416, 'The file is smaller than the range'))
  }

  const response = describeFile(found, range)

  return method === 'HEAD' || found.stats.size === 0
    ? response
    : { ...response, body: await openFile(found.file, range) }
}

/**
 * Sends a file, unless the user already has it
 * @private
 * @sig sendFile : (Request, File, Number) -> Promise Response
 */
async function sendFile ({ method, headers = {} }, found, maxAge) {
  const caching = cachingHeaders(found.stats, maxAge)

  if (isFresh(headers, caching.etag, found.stats.mtime)) {
    return { status: 304, headers: caching, body: '' }
  }

  // Only a GET can ask for a part
  const range = findRange(method === 'GET' ? headers : {}, found.stats)
  const response = await sendRange(method, found, range)

  return range.type === 'outside' ? response : withHeaders(caching, response)
}

/**
 * Checks if something is a file, anything else like a socket or a device is never sent
 * @private
 * @sig isFile : File | null -> Boolean
 */
function isFile (found) {
  return found !== null && found.stats.isFile()
}

/**
 * The answer when there is nothing to send
 * @private
 * @sig notFound : Request -> Response
 */
function notFound ({ path }) {
  return _text(404, `Unable to find ${path}`)
}

/**
 * Answers a request for a file
 * @private
 * @sig answerFile : (Request, File | null, Number) -> Response | Promise Response
 */
function answerFile (request, found, maxAge) {
  return isFile(found) && !request.path.endsWith('/') ? sendFile(request, found, maxAge) : notFound(request)
}

/**
 * Answers a request for a folder with its index.html
 * @private
 * @sig answerFolder : (Request, File | null, Number) -> Response | Promise Response
 */
function answerFolder (request, index, maxAge) {
  if (!isFile(index)) {
    return notFound(request)
  }

  // Relative links in the page only work when the path ends with a slash
  return request.path.endsWith('/') ? sendFile(request, index, maxAge) : redirect(302, `${request.path}/`)
}

/**
 * Finds the path of the file a request is for
 * @private
 * @sig findWanted : Request -> String
 */
function findWanted ({ path, params }) {
  if (params['*'] === undefined) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `serveStatic can not tell which file ${path} is for, because its route does not end in "*".`,
      example: 'GET(\'/files/*\', serveStatic({ root: \'public\' }))'
    })
  }

  return params['*']
}

/**
 * Makes a handler that serves the files in a folder, for a route that ends in `*`
 * Folders are answered with their index.html
 * @public
 * @category Handlers
 * @sig serveStatic : Options -> Handler
 * @overload
 * @param {StaticOptions} options Options for serving files
 * @returns {Handler<any>} A handler to use in a route, like GET('/files/*', serveStatic({ root: 'public' }))
 * @example
 * GET('/files/*', serveStatic({ root: 'public', maxAge: 3600 }))
 */
export function serveStatic ({ root, maxAge = 0, dotfiles = false } = /** @type {any} */ ({})) {
  const folder = findRoot(root)

  if (!Number.isInteger(maxAge) || maxAge < 0) {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need a whole number of seconds for the maxAge of serveStatic, but I got ${_describe(maxAge)}.`,
      example: 'serveStatic({ root: \'public\', maxAge: 3600 })',
      hint: 'An hour is 3600 seconds, and a day is 86400.'
    })
  }

  return async function staticHandler (request) {
    const wanted = findWanted(request)
    const found = isSafe(wanted, dotfiles) ? await lookUp(folder, wanted) : null

    return found?.stats.isDirectory()
      ? answerFolder(request, await lookUp(folder, path.join(wanted, 'index.html')), maxAge)
      : answerFile(request, found, maxAge)
  }
}
