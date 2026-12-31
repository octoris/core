import http from 'node:http'
import { parse } from 'node:querystring'
import { _describe } from '../_internals/_describe.js'
import { _hasBody } from '../_internals/_hasBody.js'
import { _mistake } from '../_internals/_mistake.js'
import { _skipRest } from './_skipRest.js'
import { makeClose } from './close.js'

/**
 * @import { Handler, IncomingMessage, OnError, Running, ServerOptions, ServerResponse } from '../types.js'
 * @import { AddressInfo } from 'node:net'
 */

/**
 * This is the edge of the framework, reading requests and writing responses happens
 * here so that everything else can work with plain data.
 */

/**
 * Splits a request url into its path and query string. Proxies are allowed to send
 * the full url, so that has to work as well.
 * @private
 * @sig splitUrl : String -> [String, String]
 */
function splitUrl (url) {
  if (!url.startsWith('/')) {
    const parsed = URL.parse(url)

    return parsed ? [parsed.pathname, parsed.search.slice(1)] : [url, '']
  }

  const index = url.indexOf('?')

  return index === -1 ? [url, ''] : [url.slice(0, index), url.slice(index + 1)]
}

/**
 * Describes a node request as plain data
 * @private
 * @sig toRequest : IncomingMessage -> Request
 */
function toRequest (raw) {
  const [path, search] = splitUrl(raw.url)

  return { method: raw.method, path, params: {}, query: parse(search), headers: raw.headers, raw }
}

/**
 * Guesses what went wrong when something else than a response was returned
 * @private
 * @sig responseHint : a -> String
 */
function responseHint (response) {
  if (response === undefined) {
    return 'Is there a return missing?'
  }

  return typeof response === 'function'
    ? 'Is a response helper missing an argument? For example, an empty response is send(204, \'\')'
    : 'Use json to send data, and send for text, bytes and streams.'
}

/**
 * Throws a helpful error for something that is not a response, name is what returned it
 * @private
 * @sig checkResponse : (String, IncomingMessage, a) -> undefined
 */
function checkResponse (name, raw, response) {
  if (!Number.isInteger(response?.status)) {
    throw _mistake({
      code: 'OCTORIS_NO_RESPONSE',
      problem: `${name} for ${raw.method} ${splitUrl(raw.url)[0]} has to return a response, but it returned ${_describe(response)}.`,
      example: 'return json(200, { id: 1 })',
      hint: responseHint(response)
    })
  }
}

/**
 * Checks if a body is a stream
 * @private
 * @sig isStream : Body -> Boolean
 */
function isStream (body) {
  return typeof body?.pipe === 'function'
}

/**
 * Checks if a status never comes with a body
 * @private
 * @sig isEmpty : Number -> Boolean
 */
function isEmpty (status) {
  return status === 204 || status === 304
}

/**
 * Throws when a body is a stream that failed or closed before it could be sent
 * @private
 * @sig checkStream : Body -> undefined
 */
function checkStream (body) {
  if (body?.errored) {
    throw body.errored
  }

  if (body?.destroyed) {
    throw _mistake({
      code: 'OCTORIS_STREAM_CLOSED',
      problem: 'The stream in this response was already closed, so there is nothing left to send.',
      example: 'send(200, createReadStream(\'cat.png\'))',
      hint: 'A stream only works once, so make a new one for every request.'
    })
  }
}

/**
 * Works out the content length, streams and statuses without a body do not have one.
 * A handler can also set its own, in any case when the response was written by hand.
 * @private
 * @sig contentLength : Response -> Headers
 */
function contentLength ({ status, headers = {}, body }) {
  const isKnown = Object.keys(headers).some(name => name.toLowerCase() === 'content-length')

  return isKnown || isEmpty(status) || isStream(body) ? {} : { 'content-length': Buffer.byteLength(body ?? '') }
}

/**
 * Closes a body that is not going to be sent because an open stream can hold on to a file
 * @private
 * @sig discard : Body -> undefined
 */
function discard (body) {
  if (typeof body?.destroy === 'function') {
    body.destroy()
  }
}

/**
 * Waits until a slow user is ready for more, or has left
 * @private
 * @sig waitForUser : ServerResponse -> Promise undefined
 * @returns {Promise<void>}
 */
function waitForUser (res) {
  return new Promise(resolve => {
    function done () {
      res.off('drain', done)
      res.off('close', done)
      resolve()
    }

    res.on('drain', done)
    res.on('close', done)
  })
}

/**
 * Sends a stream piece by piece. Node has pipeline for this, but that hides some errors
 * and throws others where nobody can catch them, which stops the whole process.
 * @private
 * @sig sendStream : (Readable, ServerResponse) -> Promise undefined
 */
async function sendStream (stream, res) {
  // The stream can be waiting for data when the user leaves, this makes it stop
  res.once('close', () => discard(stream))

  for await (const chunk of stream) {
    if (res.destroyed) {
      return
    }

    if (!res.write(chunk)) {
      await waitForUser(res)
    }
  }

  res.end()
}

/**
 * Sends the status and headers
 * @private
 * @sig sendHead : (ServerResponse, Response) -> undefined
 */
function sendHead (res, response) {
  const length = contentLength(response)

  // Makes node fail when the body does not match its content length, like for a file that
  // shrinks while it is sent. Without this the user keeps waiting for the rest.
  // A length we counted is always right, and skipping the check there is noticeably faster.
  res.strictContentLength = !('content-length' in length)

  try {
    res.writeHead(response.status, { ...length, ...response.headers })
  } catch (error) {
    discard(response.body)

    throw error
  }
}

/**
 * Sends the body, if this request and status can have one
 * @private
 * @sig sendBody : (IncomingMessage, ServerResponse, Response) -> Promise undefined
 */
async function sendBody (raw, res, { status, body }) {
  if (raw.method === 'HEAD' || isEmpty(status)) {
    discard(body)
    res.end()
  } else if (isStream(body)) {
    await sendStream(body, res)
  } else {
    res.end(body)
  }
}

/**
 * Writes a response out to the user
 * @private
 * @sig write : (IncomingMessage, ServerResponse, Response) -> Promise undefined
 */
async function write (raw, res, response) {
  checkStream(response.body)

  // The user already left, there is nobody to send this to
  if (res.destroyed) {
    return discard(response.body)
  }

  if (_hasBody(raw.headers)) {
    // Has to go first, Node has its own listener that throws the body away without a limit
    res.prependOnceListener('finish', () => _skipRest(raw))
  }

  sendHead(res, response)

  return sendBody(raw, res, response)
}

/**
 * Answers with an error response, or cuts the connection when part of another
 * response was already sent
 * @private
 * @sig recover : (IncomingMessage, ServerResponse, Response) -> Promise undefined
 */
async function recover (raw, res, response) {
  if (res.headersSent) {
    res.destroy()
  } else {
    checkResponse('onError', raw, response)
    await write(raw, res, response)
  }
}

/**
 * The default for onError, prints the error and hides the details from the user
 * @private
 * @sig logError : Error -> Response
 */
function logError (error) {
  console.error(error)

  return {
    status: 500,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
    body: 'Something borked Jim!'
  }
}

/**
 * Turns a handler into a listener for node's own http servers
 * @public
 * @category Server
 * @sig toListener : (Handler, Options) -> (IncomingMessage, ServerResponse) -> Promise undefined
 * @param {Handler} app The handler to run for every request
 * @param {{ onError?: OnError }} [options] The onError option takes an error and the request, and gives back a response
 * @returns {(raw: IncomingMessage, res: ServerResponse) => Promise<void>} A listener that can be given to http.createServer
 * @example
 * http.createServer(toListener(app)).listen(3000)
 */
export function toListener (app, { onError = logError } = {}) {
  if (typeof app !== 'function') {
    throw _mistake({
      code: 'OCTORIS_INVALID_APP',
      problem: `I need an app to send requests to, but I got ${_describe(app)}.`,
      example: 'const app = router([\n  GET(\'/\', home)\n])\n\nlisten({ port: 3000 }, app)',
      hint: Array.isArray(app) ? 'Your routes need to go through router first.' : undefined
    })
  }

  if (typeof onError !== 'function') {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need a function for onError, but I got ${_describe(onError)}.`,
      example: 'onError: (error, request) => send(500, \'Sorry!\')'
    })
  }

  return async function listener (raw, res) {
    const request = toRequest(raw)

    try {
      const response = await app(request)

      checkResponse('The handler', raw, response)
      await write(raw, res, response)
    } catch (error) {
      // The user closed the connection early, there is nobody left to answer
      if ((res.destroyed && error?.code === 'ERR_STREAM_PREMATURE_CLOSE') || (error && error === raw.errored)) {
        return
      }

      try {
        await recover(raw, res, await onError(error, request))
      } catch (secondError) {
        await recover(raw, res, logError(secondError))
      }
    }
  }
}

/**
 * Starts a server for an app
 * @public
 * @category Server
 * @sig listen : (Options, Handler) -> Promise { url : String, server : Server, close : { timeout : Number } -> Promise undefined }
 * @param {ServerOptions} options Anything node's server.listen takes, such as port and host, and onError.
 *   The onError option takes an error and the request, and gives back a response
 * @param {Handler} app The handler to run for every request
 * @returns {Promise<Running>} The url, node's server, and a close function. Rejects when it is not able to start.
 *   Calling close lets running requests finish, and cuts off what is left after a timeout of 10 seconds
 * @example
 * const { url, close } = await listen({ port: 3000 }, app)
 *
 * console.log(`Listening on ${url}`)
 */
export async function listen (options, app) {
  if (options === null || typeof options !== 'object') {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need an object with options for listen, but I got ${_describe(options)}.`,
      example: `listen({ port: ${Number.isInteger(options) ? options : 3000} }, app)`,
      hint: typeof options === 'function' ? 'The options come first, and then the app.' : undefined
    })
  }

  const { onError, ...address } = options
  const server = http.createServer(toListener(app, { onError }))
  const close = makeClose(server)

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(address, () => {
      server.off('error', reject)

      const { port } = /** @type {AddressInfo} */ (server.address())
      const host = address.host?.includes(':') ? `[${address.host}]` : address.host

      resolve({ url: `http://${host ?? 'localhost'}:${port}`, server, close })
    })
  })
}
