import { _addHeader } from './_internals/_addHeader.js'
import { _describe } from './_internals/_describe.js'
import { _mistake } from './_internals/_mistake.js'
import { send, withHeaders } from './responses.js'

/**
 * @import { CorsOptions, Handler, OctorisRequest } from './types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Options :
 *   { origins : String[], credentials : Boolean, expose : String[], maxAge : Number | undefined
 *   , unknown : String[] }
 */

/**
 * Writes an origin the way browsers do, without a path and with a normal port left out
 * @private
 * @sig cleanOrigin : String -> String | undefined
 */
function cleanOrigin (origin) {
  const url = URL.parse(origin)

  // Apps can have their own kind of origin, like capacitor://localhost
  return url?.host ? `${url.protocol}//${url.host}` : undefined
}

/**
 * Finds the first origin that a browser would never send
 * @private
 * @sig findOddOrigin : a[] -> a | undefined
 */
function findOddOrigin (origins) {
  return origins.find(origin => origin !== '*' && cleanOrigin(origin) !== origin)
}

/**
 * Checks if a value is a list of names that headers can have
 * @private
 * @sig isHeaderList : a -> Boolean
 */
function isHeaderList (value) {
  return Array.isArray(value) && value.every(name => typeof name === 'string' && /^[\w-]+$/.test(name))
}

/**
 * Everything that can be wrong with the options, the first rule that is broken gets explained
 *
 * Rule : { isBroken : Options -> Boolean, problem : Options -> String, example : Options -> String, hint : String | undefined }
 * @type {{ isBroken: (options: any) => boolean, problem: (options: any) => string, example: (options: any) => string, hint?: string }[]}
 */
const rules = [
  {
    isBroken: ({ unknown }) => unknown.length > 0,
    problem: ({ unknown }) => `I do not know the option ${unknown[0]} for withCors.`,
    example: () => 'withCors({ origin: \'https://example.com\' }, app)',
    hint: 'I know these: origin, credentials, expose, maxAge. Any method and header is fine for an origin you allow, so there are no options for those.'
  },
  {
    isBroken: ({ origins }) => origins.length === 0 || origins.some(origin => typeof origin !== 'string'),
    problem: ({ origins }) => `I need an origin for withCors, but I got ${origins.length ? _describe(origins.find(origin => typeof origin !== 'string')) : 'an empty list'}.`,
    example: () => 'withCors({ origin: \'https://example.com\' }, app)',
    hint: 'This is the website that can use your app. It can be a list too, or \'*\' for every website.'
  },
  {
    isBroken: ({ origins }) => findOddOrigin(origins) !== undefined,
    problem: ({ origins }) => `The origin ${findOddOrigin(origins)} for withCors would never match, because browsers write it in a different way.`,
    example: ({ origins }) => `withCors({ origin: '${cleanOrigin(findOddOrigin(origins)) ?? 'https://example.com'}' }, app)`,
    hint: 'An origin is only the start of a url, like https://example.com or http://localhost:5173, without a slash at the end.'
  },
  {
    isBroken: ({ origins }) => origins.includes('*') && origins.length > 1,
    problem: () => 'The list of origins for withCors has a \'*\' in it, so the others do not do anything.',
    example: () => 'withCors({ origin: \'*\' }, app)',
    hint: 'Remove the \'*\' if you only want to allow the others.'
  },
  {
    isBroken: ({ credentials }) => typeof credentials !== 'boolean',
    problem: ({ credentials }) => `The option credentials of withCors has to be true or false, but I got ${_describe(credentials)}.`,
    example: () => 'withCors({ origin: \'https://example.com\', credentials: true }, app)'
  },
  {
    isBroken: ({ origins, credentials }) => credentials && origins.includes('*'),
    problem: () => 'withCors can not allow cookies for every website, browsers do not accept that.',
    example: () => 'withCors({ origin: \'https://example.com\', credentials: true }, app)',
    hint: 'With this, any website could use your app as the user that is logged in. List the ones you trust.'
  },
  {
    isBroken: ({ expose }) => !isHeaderList(expose),
    problem: ({ expose }) => `I need a list with names of headers for the expose option of withCors, but I got ${_describe(expose)}.`,
    example: () => 'withCors({ origin: \'https://example.com\', expose: [\'x-total\'] }, app)'
  },
  {
    isBroken: ({ maxAge }) => maxAge !== undefined && !(Number.isInteger(maxAge) && maxAge >= 0),
    problem: ({ maxAge }) => `I need a whole number of seconds for the maxAge of withCors, but I got ${_describe(maxAge)}.`,
    example: () => 'withCors({ origin: \'https://example.com\', maxAge: 3600 }, app)'
  }
]

/**
 * Reads the options, throws when they can not work
 * @private
 * @sig readOptions : Object -> Options
 */
function readOptions (options) {
  if (options === null || typeof options !== 'object') {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need an object with options for withCors, but I got ${_describe(options)}.`,
      example: 'withCors({ origin: \'https://example.com\' }, app)',
      hint: typeof options === 'function' ? 'The options come first, and then your app.' : undefined
    })
  }

  const { origin, credentials = false, expose = [], maxAge, ...unknown } = options
  const checked = { origins: [origin].flat(), credentials, expose, maxAge, unknown: Object.keys(unknown) }
  const broken = rules.find(({ isBroken }) => isBroken(checked))

  if (broken) {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: broken.problem(checked),
      example: broken.example(checked),
      hint: broken.hint
    })
  }

  return checked
}

/**
 * Describes who can use a response, there is nothing in here for a website that is not allowed
 * @private
 * @sig allowHeaders : (Options, String | undefined) -> Headers
 */
function allowHeaders ({ origins, credentials }, origin) {
  if (origins.includes('*')) {
    return { 'access-control-allow-origin': '*' }
  }

  return origins.includes(origin)
    ? { 'access-control-allow-origin': origin, ...(credentials && { 'access-control-allow-credentials': 'true' }) }
    : {}
}

/**
 * Checks if a browser asks for permission, before it sends the real request
 * @private
 * @sig isPreflight : Request -> Boolean
 */
function isPreflight ({ method, headers }) {
  return method === 'OPTIONS' && headers?.origin !== undefined && headers['access-control-request-method'] !== undefined
}

/**
 * Answers a browser that asks for permission. Any method and header is fine
 * for a website that is allowed, the router still answers with a 405 or 404.
 * @private
 * @sig answerPreflight : (Options, Request) -> Response
 */
function answerPreflight (options, { headers }) {
  const allowed = allowHeaders(options, headers.origin)
  const response = withHeaders({ vary: 'origin, access-control-request-method, access-control-request-headers' }, send(204, ''))

  if (!allowed['access-control-allow-origin']) {
    return response
  }

  const asked = headers['access-control-request-headers']

  return withHeaders({
    ...allowed,
    'access-control-allow-methods': headers['access-control-request-method'],
    ...(asked && { 'access-control-allow-headers': asked }),
    ...(options.maxAge !== undefined && { 'access-control-max-age': String(options.maxAge) })
  }, response)
}

/**
 * Adds the headers that let a website read a response
 * @private
 * @sig addCors : (Options, Request, Response) -> Response
 */
function addCors (options, { headers }, response) {
  const allowed = allowHeaders(options, headers?.origin)
  const exposed = options.expose.length > 0 && { 'access-control-expose-headers': options.expose.join(', ') }
  const answer = withHeaders(allowed['access-control-allow-origin'] ? { ...allowed, ...exposed } : {}, response)

  // The answer is different for each website, so a cache can not use it for another one
  return options.origins.includes('*') ? answer : _addHeader('vary', 'origin', answer)
}

/**
 * Middleware that lets other websites use your app from a browser, also known as CORS.
 * Put it around your whole app, because it answers questions from browsers that no route has
 * @public
 * @category Middleware
 * @sig withCors : Options -> Handler -> Handler
 * @overload
 * @param {CorsOptions} options The origin that is allowed, or a list of them, and optionally credentials to allow cookies,
 *   expose for headers that scripts can read, and maxAge in seconds
 * @param {Handler<Req>} handler Your app
 * @returns {Handler<Req>} A new handler, that also answers when a browser asks for permission
 * @template [Req=OctorisRequest]
 * @example
 * listen({ port: 3000 }, withCors({ origin: 'https://example.com' }, app))
 */
/**
 * Without a handler it gives back middleware that waits for one
 * @overload
 * @param {CorsOptions} options The websites that are allowed, and what they can do
 * @returns {<Req = OctorisRequest>(handler: Handler<Req>) => Handler<Req>} Middleware to wrap your app with
 */
/** @returns {any} */
export function withCors (options, handler) {
  const checked = readOptions(options)

  if (arguments.length < 2) {
    return next => withCors(options, next)
  }

  if (typeof handler !== 'function') {
    throw _mistake({
      code: 'OCTORIS_INVALID_HANDLER',
      problem: `I need a handler for withCors, but I got ${_describe(handler)}.`,
      example: 'withCors({ origin: \'https://example.com\' }, app)'
    })
  }

  return async function corsHandler (request) {
    return isPreflight(request)
      ? answerPreflight(checked, request)
      : addCors(checked, request, await handler(request))
  }
}
