import { _describe } from '../_internals/_describe.js'
import { _mistake } from '../_internals/_mistake.js'
import { _text } from '../_internals/_text.js'
import { _cleanOrigin } from './_cleanOrigin.js'

/**
 * @import { Handler, OctorisRequest, SameOriginOptions } from '../types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Options : { allow : String[], unknown : String[] }
 */

// These only read something, so they are fine from anywhere
const readingMethods = ['GET', 'HEAD', 'OPTIONS', 'TRACE']

/**
 * Finds the first origin that a browser would never send
 * @private
 * @sig findOddOrigin : a[] -> a | undefined
 */
function findOddOrigin (origins) {
  return origins.find(origin => _cleanOrigin(origin) !== origin)
}

/**
 * Everything that can be wrong with the options, the first rule that is broken gets explained
 *
 * Rule : { isBroken : Options -> Boolean, problem : Options -> String, example : Options -> String, hint : String }
 * @private
 */
const rules = [
  {
    isBroken: ({ unknown }) => unknown.length > 0,
    problem: ({ unknown }) => `I do not know the option ${unknown[0]} for withSameOrigin.`,
    example: () => 'withSameOrigin({ allow: \'https://example.com\' }, app)',
    hint: 'The only option is allow, for other websites that you trust.'
  },
  {
    isBroken: ({ allow }) => allow.some(origin => typeof origin !== 'string'),
    problem: ({ allow }) => `I need an origin for the allow option of withSameOrigin, but I got ${_describe(allow.find(origin => typeof origin !== 'string'))}.`,
    example: () => 'withSameOrigin({ allow: \'https://example.com\' }, app)',
    hint: 'It can be a list of origins too. Leave it out when only your own website sends requests.'
  },
  {
    isBroken: ({ allow }) => allow.includes('*'),
    problem: () => 'withSameOrigin can not allow every website, because refusing them is all that it does.',
    example: () => 'withSameOrigin({ allow: \'https://example.com\' }, app)',
    hint: 'List the websites you trust, or do not use withSameOrigin.'
  },
  {
    isBroken: ({ allow }) => findOddOrigin(allow) !== undefined,
    problem: ({ allow }) => `The origin ${findOddOrigin(allow)} for withSameOrigin would never match, because browsers write it in a different way.`,
    example: ({ allow }) => `withSameOrigin({ allow: '${_cleanOrigin(findOddOrigin(allow)) ?? 'https://example.com'}' }, app)`,
    hint: 'An origin is only the start of a url, like https://example.com or http://localhost:5173, without a slash at the end.'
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
      problem: `I need an object with options for withSameOrigin, but I got ${_describe(options)}.`,
      example: 'withSameOrigin({}, app)',
      hint: typeof options === 'function' ? 'The options come first, use {} when you do not need any.' : undefined
    })
  }

  const { allow = [], ...unknown } = options
  const checked = { allow: [allow].flat(), unknown: Object.keys(unknown) }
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
 * Checks if a request came from another website. Browsers say this in sec-fetch-site, but leave it
 * out without https. Then the origin has to be on the same host. Programs like curl send neither.
 * @private
 * @sig isFromElsewhere : Headers -> Boolean
 */
function isFromElsewhere ({ 'sec-fetch-site': site, origin, host }) {
  if (site !== undefined) {
    return site !== 'same-origin' && site !== 'none'
  }

  return origin !== undefined && URL.parse(origin)?.host !== host
}

/**
 * Middleware that refuses requests that change something when another website sent them, also known as CSRF.
 * Without it, a form on another website could do something as the user that is logged in to yours
 * @public
 * @category Middleware
 * @sig withSameOrigin : { allow : String | String[] } -> Handler -> Handler
 * @overload
 * @param {SameOriginOptions} options Optionally allow, with the origin of another website you trust or a list of them
 * @param {Handler<Req>} handler Your app
 * @returns {Handler<Req>} A new handler, it answers with a 403 when a request came from another website
 * @template [Req=OctorisRequest]
 * @example
 * listen({ port: 3000 }, withSameOrigin({}, app))
 */
/**
 * Without a handler it gives back middleware that waits for one
 * @overload
 * @param {SameOriginOptions} options Other websites that you trust
 * @returns {<Req = OctorisRequest>(handler: Handler<Req>) => Handler<Req>} Middleware to wrap your app with
 */
/** @returns {any} */
export function withSameOrigin (options, handler) {
  const { allow } = readOptions(options)

  if (arguments.length < 2) {
    return next => withSameOrigin(options, next)
  }

  if (typeof handler !== 'function') {
    throw _mistake({
      code: 'OCTORIS_INVALID_HANDLER',
      problem: `I need a handler for withSameOrigin, but I got ${_describe(handler)}.`,
      example: 'withSameOrigin({}, app)'
    })
  }

  return async function sameOriginHandler (request) {
    const { method, headers = {} } = request
    const isFine = readingMethods.includes(method) || allow.includes(headers.origin) || !isFromElsewhere(headers)

    return isFine ? handler(request) : _text(403, 'This request came from another website')
  }
}
