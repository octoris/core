import { _curry2 } from './_internals/_curry2.js'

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
 * Throws unless the status is one a finished response can have
 * @private
 * @sig checkStatus : Number -> undefined
 */
function checkStatus (status) {
  if (!Number.isInteger(status) || status < 200 || status > 599) {
    throw new TypeError(`Response status must be a whole number from 200 to 599, got ${String(status)}`)
  }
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
 * @sig send : Number -> Body -> Response
 * @param {Number} status The status code
 * @param {String|Uint8Array|Readable} body The data to send, use an empty string to send nothing
 * @returns {Object} The response as plain data
 */
export const send = _curry2(function send (status, body) {
  checkStatus(status)

  if (typeof body !== 'string' && !(body instanceof Uint8Array) && typeof body?.pipe !== 'function') {
    throw new TypeError('send body must be a string, bytes or a stream, use json for other data')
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
 * @sig json : Number -> a -> Response
 * @param {Number} status The status code
 * @param {Any} data Anything JSON.stringify can handle
 * @returns {Object} The response as plain data
 */
export const json = _curry2(function json (status, data) {
  checkStatus(status)

  const body = JSON.stringify(data)

  if (body === undefined) {
    throw new TypeError(`json can not send ${typeof data} as data`)
  }

  return { status, headers: { 'content-type': 'application/json' }, body }
})

/**
 * Describes a redirect to another url
 * @public
 * @function
 * @sig redirect : Number -> String -> Response
 * @param {Number} status The redirect status code: 301, 302, 303, 307 or 308
 * @param {String} url Where to send the user
 * @returns {Object} The response as plain data
 */
export const redirect = _curry2(function redirect (status, url) {
  if (!redirectCodes.includes(status)) {
    throw new TypeError(`redirect status must be one of ${redirectCodes.join(', ')}, got ${String(status)}`)
  }

  if (typeof url !== 'string') {
    throw new TypeError('redirect url must be a string')
  }

  return { status, headers: { location: encodeUrl(url) }, body: '' }
})

/**
 * Adds headers to a response, replacing any it already has with the same name
 * @public
 * @function
 * @sig withHeaders : Object -> Response -> Response
 * @param {Object} headers The headers to add, names can be in any case
 * @param {Object} response The response to add them to
 * @returns {Object} A new response, the original is left alone
 */
export const withHeaders = _curry2(function withHeaders (headers, response) {
  return { ...response, headers: { ...response.headers, ...lowerCaseKeys(headers) } }
})
