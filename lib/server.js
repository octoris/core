import http from 'node:http'
import { parse } from 'node:querystring'
import { makeClose } from './close.js'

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
 * Throws a helpful error when a handler gives back something that is not a response
 * @private
 * @sig checkResponse : a -> undefined
 */
function checkResponse (response) {
  if (typeof response === 'function') {
    throw new TypeError('A handler returned a function, is a response helper missing an argument?')
  }

  if (!Number.isInteger(response?.status)) {
    throw new TypeError('A handler must return a response, like the ones made by send or json')
  }
}

/**
 * Throws when a stream failed or closed before it could be sent
 * @private
 * @sig checkStream : Readable -> undefined
 */
function checkStream (stream) {
  if (stream.errored) {
    throw stream.errored
  }

  if (stream.destroyed) {
    throw new Error('The stream of a response was already closed')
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

  if (isKnown || status === 204 || status === 304 || typeof body?.pipe === 'function') {
    return {}
  }

  return { 'content-length': Buffer.byteLength(body ?? '') }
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
 * Writes a response out to the user
 * @private
 * @sig write : (IncomingMessage, ServerResponse, Response) -> Promise undefined
 */
async function write (raw, res, response) {
  checkResponse(response)

  const { status, headers, body } = response
  const isStream = typeof body?.pipe === 'function'

  if (isStream) {
    checkStream(body)
  }

  // The user already left, there is nobody to send this to
  if (res.destroyed) {
    return discard(body)
  }

  // Makes node fail when the body does not match its content length, like for a file that
  // shrinks while it is sent. Without this the user keeps waiting for the rest.
  res.strictContentLength = true

  try {
    res.writeHead(status, { ...contentLength(response), ...headers })
  } catch (error) {
    discard(body)

    throw error
  }

  if (raw.method === 'HEAD' || status === 204 || status === 304) {
    discard(body)
    res.end()
  } else if (isStream) {
    await sendStream(body, res)
  } else {
    res.end(body)
  }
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
 * @sig toListener : (Handler, Options) -> (IncomingMessage, ServerResponse) -> Promise undefined
 * @param {Function} app The handler to run for every request
 * @param {Object} [options] Options for the listener
 * @param {Function} [options.onError] Takes an error and the request, and gives back a response
 * @returns {Function} A listener that can be given to http.createServer
 */
export function toListener (app, { onError = logError } = {}) {
  return async function listener (raw, res) {
    const request = toRequest(raw)

    try {
      await write(raw, res, await app(request))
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
 * @sig listen : (Options, Handler) -> Promise { url : String, server : Server, close : { timeout : Number } -> Promise undefined }
 * @param {Object} options Anything node's server.listen takes, such as port and host
 * @param {Function} [options.onError] Takes an error and the request, and gives back a response
 * @param {Function} app The handler to run for every request
 * @returns {Promise} The url, node's server, and a close function. Rejects when it is not able to start.
 *   Calling close lets running requests finish, and cuts off what is left after a timeout of 10 seconds
 */
export function listen ({ onError, ...options }, app) {
  const server = http.createServer(toListener(app, { onError }))
  const close = makeClose(server)

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(options, () => {
      server.off('error', reject)

      const host = options.host?.includes(':') ? `[${options.host}]` : options.host

      resolve({ url: `http://${host ?? 'localhost'}:${server.address().port}`, server, close })
    })
  })
}
