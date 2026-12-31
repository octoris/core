import { realpathSync, statSync } from 'node:fs'
import { open, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { _describe } from './_internals/_describe.js'
import { _mistake } from './_internals/_mistake.js'
import { _text } from './_internals/_text.js'
import { redirect, withHeaders } from './responses.js'

/**
 * @import { Handler, StaticOptions } from './types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Options : { root : String, maxAge : Number, dotfiles : Boolean }
 * File : { file : String, stats : Stats }
 *
 * Range :
 *   { type : 'all' }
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
 * Works out which part of a file the user asked for, start and end are both included
 * Asking for several parts at once is rare, those requests get the whole file
 * @private
 * @sig findRange : (Headers, Stats) -> Range
 * @returns {any}
 */
function findRange (headers, { size, mtime }) {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(headers.range) ?? []
  const condition = headers['if-range']

  // The user has a part of an older version, so it needs the whole file again
  const isOutdated = condition !== undefined && condition !== mtime.toUTCString()

  if (size === 0 || isOutdated || (!first && !last)) {
    return { type: 'all' }
  }

  // Without a start it asks for the end of the file, bytes=-500 is the last 500 bytes
  if (!first) {
    return Number(last) === 0
      ? { type: 'outside' }
      : { type: 'part', start: Math.max(size - Number(last), 0), end: size - 1 }
  }

  const start = Number(first)
  const end = last ? Number(last) : Infinity

  if (end < start) {
    return { type: 'all' }
  }

  return start < size ? { type: 'part', start, end: Math.min(end, size - 1) } : { type: 'outside' }
}

/**
 * Describes the response for a file
 * @private
 * @sig sendFile : (Request, File, Number) -> Promise Response
 */
async function sendFile ({ method, headers = {} }, { file, stats }, maxAge) {
  const etag = `W/"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`
  const caching = {
    etag,
    'last-modified': stats.mtime.toUTCString(),
    'cache-control': `public, max-age=${maxAge}`
  }

  if (isFresh(headers, etag, stats.mtime)) {
    return { status: 304, headers: caching, body: '' }
  }

  const range = method === 'GET' ? findRange(headers, stats) : { type: 'all' }

  if (range.type === 'outside') {
    return withHeaders({ 'content-range': `bytes */${stats.size}` }, _text(416, 'The file is smaller than the range'))
  }

  const isPart = range.type === 'part'
  const { start, end } = isPart ? range : { start: 0, end: stats.size - 1 }
  const response = {
    status: isPart ? 206 : 200,
    headers: {
      ...caching,
      ...(isPart && { 'content-range': `bytes ${start}-${end}/${stats.size}` }),
      'accept-ranges': 'bytes',
      'content-type': contentTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'content-length': end - start + 1,
      'x-content-type-options': 'nosniff'
    },
    body: ''
  }

  if (method === 'HEAD' || stats.size === 0) {
    return response
  }

  // Opening the file first means a file that can not be read is a normal error
  const handle = await open(file)

  // A file that is still growing would not match the content length without an end
  return { ...response, body: handle.createReadStream({ start, end }) }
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
    const wanted = request.params['*']

    if (wanted === undefined) {
      throw _mistake({
        code: 'OCTORIS_INVALID_PATH',
        problem: `serveStatic can not tell which file ${request.path} is for, because its route does not end in "*".`,
        example: 'GET(\'/files/*\', serveStatic({ root: \'public\' }))'
      })
    }

    const notFound = _text(404, `Unable to find ${request.path}`)
    const found = isSafe(wanted, dotfiles) ? await lookUp(folder, wanted) : null
    const hasSlash = request.path.endsWith('/')

    if (found?.stats.isDirectory()) {
      const index = await lookUp(folder, path.join(wanted, 'index.html'))

      if (!index?.stats.isFile()) {
        return notFound
      }

      // Relative links in the page only work when the path ends with a slash
      return hasSlash ? sendFile(request, index, maxAge) : redirect(302, `${request.path}/`)
    }

    // Anything else, like a socket or a device, is never sent
    return found?.stats.isFile() && !hasSlash ? sendFile(request, found, maxAge) : notFound
  }
}
