import { _curry2 } from '../_internals/_curry2.js'
import { _describe } from '../_internals/_describe.js'
import { _mistake } from '../_internals/_mistake.js'
import { _isHtml } from '../_internals/_toHtml.js'

/**
 * @import { Body, Html, OctorisResponse } from '../types.js'
 * @import { OutgoingHttpHeaders } from 'node:http'
 */

/**
 * Types used in the signatures below:
 *
 * Headers : Map of lower case header names to a String or String[]
 * Body : String | Uint8Array | Readable
 * Response : { status : Number, headers : Headers, body : Body }
 */

function ignore () {}

const redirectCodes = [301, 302, 303, 307, 308]

// Anything that is not allowed in a url, and any % that is not already an encoding like %20
const unsafeUrlParts = /[^!#-;=?-_a-z|~]+|%(?![0-9A-Fa-f]{2})/g

/**
 * Encodes a url and leaves the parts that are already encoded alone
 * @private
 * @sig encodeUrl : String -> String
 */
function encodeUrl (url) {
  return url.toWellFormed().replace(unsafeUrlParts, encodeURI)
}

/**
 * Throws unless the status is one a finished response can have, name is the helper that was used
 * @private
 * @sig checkStatus : (String, Number) -> undefined
 */
function checkStatus (name, status) {
  if (!Number.isInteger(status) || status < 200 || status > 599) {
    throw _mistake({
      code: 'OCTORIS_INVALID_STATUS',
      problem: `I need a status from 200 to 599 for ${name}, but I got ${_describe(status)}.`,
      example: name === 'json' ? 'json(200, { id: 1 })' : 'send(200, \'Hello!\')',
      hint: typeof status === 'string' ? 'The status comes first, and is a number without quotes.' : undefined
    })
  }
}

/**
 * Checks if a value is a promise, which usually means an await is missing
 * @private
 * @sig isPromise : a -> Boolean
 */
function isPromise (value) {
  return typeof value?.then === 'function'
}

/**
 * Header names are not case sensitive, so they are all kept in lower case
 * @private
 * @sig lowerCaseKeys : Object -> Headers
 */
function lowerCaseKeys (headers) {
  return Object.fromEntries(Object.entries(headers).map(([key, val]) => [key.toLowerCase(), val]))
}

/**
 * Picks a content type for a body, an empty body does not have one
 * @private
 * @sig contentType : Body -> Headers
 */
function contentType (body) {
  if (body === '') {
    return {}
  }

  return { 'content-type': typeof body === 'string' ? 'text/html; charset=utf-8' : 'application/octet-stream' }
}

/**
 * Describes a response with a text, binary or stream body
 * @public
 * @function
 * @type {{ (status: number, body: Body | Html): OctorisResponse, (status: number): (body: Body | Html) => OctorisResponse }}
 * @category Responses
 * @sig send : Number -> Body -> Response
 * @param {Number} status The status code
 * @param {Body | Html} body The data to send, use an empty string to send nothing
 * @returns {OctorisResponse} The response as plain data
 * @example
 * send(200, 'Hello!')
 * send(200, createReadStream('cat.png'))
 *
 * // Without a body it gives back a function that waits for one
 * const ok = send(200)
 *
 * ok('Hello!')
 */
export const send = _curry2(function send (status, content) {
  const body = _isHtml(content) ? content.html : content

  checkStatus('send', status)

  if (typeof body !== 'string' && !(body instanceof Uint8Array) && typeof body?.pipe !== 'function') {
    throw _mistake({
      code: 'OCTORIS_INVALID_BODY',
      problem: `I can send a string, bytes or a stream, but I got ${_describe(body)}.`,
      example: isPromise(body) ? 'send(200, await readPage())' : 'json(200, { id: 1 })',
      hint: isPromise(body)
        ? 'Is there an await missing? The function around it needs to be async as well.'
        : 'Use json for any other data, or send(204, \'\') to send nothing at all.'
    })
  }

  // An error nobody listens for would stop the whole process. The server checks for it
  // before sending, so it still gets reported.
  if (typeof body !== 'string') {
    body.on?.('error', ignore)
  }

  return { status, headers: contentType(body), body }
})

/**
 * Describes a json response, the data is turned into a json string for you
 * @public
 * @function
 * @type {{ (status: number, data: any): OctorisResponse, (status: number): (data: any) => OctorisResponse }}
 * @category Responses
 * @sig json : Number -> a -> Response
 * @param {Number} status The status code
 * @param {any} data Anything JSON.stringify can handle
 * @returns {OctorisResponse} The response as plain data
 * @example
 * json(200, { id: 1 })
 */
export const json = _curry2(function json (status, data) {
  checkStatus('json', status)

  if (isPromise(data)) {
    throw _mistake({
      code: 'OCTORIS_INVALID_BODY',
      problem: 'I can not turn a promise into json, it does not have its value yet.',
      example: 'json(200, await findUser(id))',
      hint: 'Is there an await missing? The function around it needs to be async as well.'
    })
  }

  const body = JSON.stringify(data)

  if (body === undefined) {
    throw _mistake({
      code: 'OCTORIS_INVALID_BODY',
      problem: `I can not turn ${_describe(data)} into json.`,
      example: 'json(200, { id: 1 })',
      hint: data === undefined ? 'Use null when there is no data, like json(200, null)' : undefined
    })
  }

  return { status, headers: { 'content-type': 'application/json' }, body }
})

/**
 * Describes a redirect to another url
 * @public
 * @function
 * @type {{ (status: number, url: string): OctorisResponse, (status: number): (url: string) => OctorisResponse }}
 * @category Responses
 * @sig redirect : Number -> String -> Response
 * @param {Number} status The redirect status code: 301, 302, 303, 307 or 308
 * @param {String} url Where to send the user
 * @returns {OctorisResponse} The response as plain data
 * @example
 * redirect(302, '/login')
 */
export const redirect = _curry2(function redirect (status, url) {
  if (!redirectCodes.includes(status)) {
    throw _mistake({
      code: 'OCTORIS_INVALID_STATUS',
      problem: `I need a status that redirects (${redirectCodes.join(', ')}), but I got ${_describe(status)}.`,
      example: 'redirect(302, \'/login\')',
      hint: typeof status === 'string' ? 'The status comes first, and then the url.' : undefined
    })
  }

  if (typeof url !== 'string') {
    throw _mistake({
      code: 'OCTORIS_INVALID_URL',
      problem: `I need a url to redirect to, but I got ${_describe(url)}.`,
      example: 'redirect(302, \'/login\')',
      hint: url instanceof URL ? 'You can use the href of a URL, like redirect(302, url.href)' : undefined
    })
  }

  return { status, headers: { location: encodeUrl(url) }, body: '' }
})

/**
 * Adds headers to a response, replacing any it already has with the same name
 * @public
 * @function
 * @type {{ (headers: OutgoingHttpHeaders, response: OctorisResponse): OctorisResponse, (headers: OutgoingHttpHeaders): (response: OctorisResponse) => OctorisResponse }}
 * @category Responses
 * @sig withHeaders : Object -> Response -> Response
 * @param {OutgoingHttpHeaders} headers The headers to add, names can be in any case
 * @param {OctorisResponse} response The response to add them to
 * @returns {OctorisResponse} A new response, the original is left alone
 * @example
 * withHeaders({ 'cache-control': 'no-store' }, json(200, { id: 1 }))
 */
export const withHeaders = _curry2(function withHeaders (headers, response) {
  if (headers === null || typeof headers !== 'object' || Symbol.iterator in headers) {
    throw _mistake({
      code: 'OCTORIS_INVALID_HEADERS',
      problem: `I need an object with headers for withHeaders, but I got ${_describe(headers)}.`,
      example: 'withHeaders({ \'cache-control\': \'no-store\' }, response)',
      hint: typeof headers?.entries === 'function' ? 'Object.fromEntries(headers) turns a Map, Headers or list of pairs into one.' : undefined
    })
  }

  if (!Number.isInteger(response?.status)) {
    throw _mistake({
      code: 'OCTORIS_NO_RESPONSE',
      problem: `I need a response to add headers to, but I got ${_describe(response)}.`,
      example: isPromise(response)
        ? 'withHeaders({ \'cache-control\': \'no-store\' }, await handler(request))'
        : 'withHeaders({ \'cache-control\': \'no-store\' }, send(200, \'Hello!\'))',
      hint: isPromise(response) ? 'Is there an await missing? Handlers can be async, so middleware has to wait for them.' : undefined
    })
  }

  return { ...response, headers: { ...response.headers, ...lowerCaseKeys(headers) } }
})
