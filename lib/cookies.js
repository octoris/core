import { _curry2 } from './_internals/_curry2.js'
import { _describe } from './_internals/_describe.js'
import { _mistake } from './_internals/_mistake.js'

/**
 * @import { CookieOptions, NewCookie, OctorisRequest, OctorisResponse } from './types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Cookie :
 *   { name : String, value : String, maxAge : Number | undefined, path : String, domain : String | undefined
 *   , httpOnly : Boolean, secure : Boolean, sameSite : 'strict' | 'lax' | 'none' }
 */

const defaults = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' }
const known = ['name', 'value', 'maxAge', 'domain', ...Object.keys(defaults)]
const sameSites = { strict: 'Strict', lax: 'Lax', none: 'None' }

// Browsers drop anything bigger without telling anyone
const maxSize = 4096

/**
 * Decodes the value of a cookie, one that is not encoded correctly is left alone
 * @private
 * @sig decode : String -> String
 */
function decode (value) {
  const text = /^".*"$/.test(value) ? value.slice(1, -1) : value

  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/**
 * Reads the cookies a browser sent along with a request.
 * A user can change these, so check them like anything else that comes from a user
 * @public
 * @category Cookies
 * @sig parseCookies : Request -> Object
 * @param {Pick<OctorisRequest, 'headers'>} request The request to read them from
 * @returns {Record<string, string | undefined>} The value of each cookie by its name, empty when there are none
 * @example
 * function home (request) {
 *   const { theme = 'light' } = parseCookies(request)
 *
 *   return json(200, { theme })
 * }
 */
export function parseCookies (request) {
  if (request === null || typeof request !== 'object') {
    throw _mistake({
      code: 'OCTORIS_INVALID_COOKIE',
      problem: `I need a request to read cookies from, but I got ${_describe(request)}.`,
      example: 'const { theme } = parseCookies(request)'
    })
  }

  // Without a prototype, so a cookie named __proto__ is just another name
  const cookies = Object.create(null)

  for (const pair of (request.headers?.cookie ?? '').split(';')) {
    const index = pair.indexOf('=')
    const name = pair.slice(0, index).trim()

    // Browsers send the one with the most specific path first, so that one counts
    if (index !== -1 && !(name in cookies)) {
      cookies[name] = decode(pair.slice(index + 1).trim())
    }
  }

  return cookies
}

/**
 * Finds an option that does not exist, like a typo
 * @private
 * @sig findUnknown : Cookie -> String | undefined
 */
function findUnknown (cookie) {
  return Object.keys(cookie).find(key => !known.includes(key))
}

/**
 * Checks if a value is text that looks like the pattern
 * @private
 * @sig matches : (RegExp, a) -> Boolean
 */
function matches (pattern, value) {
  return typeof value === 'string' && pattern.test(value)
}

/**
 * Everything that can be wrong with a cookie, the first rule that is broken gets explained.
 * Browsers drop a cookie that is not right without saying why, so it is better to say it here.
 *
 * Rule : { isBroken : Cookie -> Boolean, problem : Cookie -> String, hint : String }
 */
const rules = [
  {
    isBroken: ({ name }) => !matches(/^[\w!#$%&'*+.^`|~-]+$/, name),
    problem: ({ name }) => `I need a name for the cookie, but I got ${_describe(name)}.`,
    hint: 'A name can have letters, numbers, - and _ in it, but no spaces.'
  },
  {
    isBroken: cookie => 'expires' in cookie,
    problem: ({ name }) => `I do not know the option expires for the cookie ${name}.`,
    hint: 'Use maxAge instead, with the number of seconds it should last.'
  },
  {
    isBroken: cookie => findUnknown(cookie) !== undefined,
    problem: cookie => `I do not know the option ${findUnknown(cookie)} for the cookie ${cookie.name}.`,
    hint: `I know these: ${known.join(', ')}`
  },
  {
    isBroken: ({ value }) => typeof value !== 'string',
    problem: ({ name, value }) => `I need a string for the value of the cookie ${name}, but I got ${_describe(value)}.`,
    hint: 'Use String(value) for a number, and JSON.stringify(value) for an object or a list.'
  },
  {
    isBroken: ({ maxAge }) => maxAge !== undefined && !(Number.isInteger(maxAge) && maxAge >= 0),
    problem: ({ name, maxAge }) => `I need a whole number of seconds for the maxAge of the cookie ${name}, but I got ${_describe(maxAge)}.`,
    hint: 'Leave it out for a cookie that goes away when the browser closes.'
  },
  {
    isBroken: ({ path }) => !matches(/^\/[ -:<-~]*$/, path),
    problem: ({ name, path }) => `I need a path that starts with "/" for the cookie ${name}, but I got ${_describe(path)}.`,
    hint: 'Leave it out to use the cookie on your whole website.'
  },
  {
    isBroken: ({ domain }) => domain !== undefined && !matches(/^[a-z\d.-]+$/i, domain),
    problem: ({ name, domain }) => `I need a domain like example.com for the cookie ${name}, but I got ${_describe(domain)}.`,
    hint: 'Leave it out to only use the cookie on the domain of your app.'
  },
  {
    isBroken: ({ httpOnly }) => typeof httpOnly !== 'boolean',
    problem: ({ name, httpOnly }) => `The option httpOnly of the cookie ${name} has to be true or false, but I got ${_describe(httpOnly)}.`,
    hint: 'Leave it out to hide the cookie from scripts on the page.'
  },
  {
    isBroken: ({ secure }) => typeof secure !== 'boolean',
    problem: ({ name, secure }) => `The option secure of the cookie ${name} has to be true or false, but I got ${_describe(secure)}.`,
    hint: 'Leave it out to only send the cookie over https.'
  },
  {
    isBroken: ({ sameSite }) => !Object.hasOwn(sameSites, sameSite),
    problem: ({ name, sameSite }) => `The option sameSite of the cookie ${name} has to be 'strict', 'lax' or 'none', but I got ${_describe(sameSite)}.`,
    hint: 'Leave it out to use \'lax\', which is right for most cookies.'
  },
  {
    isBroken: ({ sameSite, secure }) => sameSite === 'none' && !secure,
    problem: ({ name }) => `The cookie ${name} has sameSite: 'none' without secure, and browsers do not accept that.`,
    hint: 'Remove secure: false, or use sameSite: \'lax\'.'
  },
  {
    isBroken: ({ name, secure }) => /^__(?:Secure|Host)-/i.test(name) && !secure,
    problem: ({ name }) => `The name ${name} promises that the cookie is secure, and browsers do not accept it without that.`,
    hint: 'Remove secure: false, or use a name without that start.'
  },
  {
    isBroken: ({ name, path, domain }) => /^__Host-/i.test(name) && (path !== '/' || domain !== undefined),
    problem: ({ name }) => `The name ${name} promises that the cookie is only for this host, and browsers do not accept it with a path or domain.`,
    hint: 'Remove the path and domain, or use a name without that start.'
  }
]

/**
 * Turns a cookie into the text for its header
 * @private
 * @sig toHeader : Cookie -> String
 */
function toHeader (options) {
  const cookie = { ...defaults, ...options }
  const broken = rules.find(({ isBroken }) => isBroken(cookie))

  if (broken) {
    throw _mistake({
      code: 'OCTORIS_INVALID_COOKIE',
      problem: broken.problem(cookie),
      example: 'withCookie({ name: \'theme\', value: \'dark\', maxAge: 3600 }, response)',
      hint: broken.hint
    })
  }

  const { name, maxAge, path, domain, httpOnly, secure, sameSite } = cookie
  const value = encodeURIComponent(cookie.value.toWellFormed())

  if (name.length + value.length > maxSize) {
    throw _mistake({
      code: 'OCTORIS_INVALID_COOKIE',
      problem: `The cookie ${name} is ${name.length + value.length} bytes, and browsers drop anything over ${maxSize}.`,
      example: 'withCookie({ name: \'cart\', value: cart.id }, response)',
      hint: 'Keep the data in your app, and only put an id in the cookie.'
    })
  }

  return [
    `${name}=${value}`,
    maxAge !== undefined && `Max-Age=${maxAge}`,
    domain && `Domain=${domain}`,
    `Path=${path}`,
    httpOnly && 'HttpOnly',
    secure && 'Secure',
    `SameSite=${sameSites[sameSite]}`
  ].filter(Boolean).join('; ')
}

/**
 * Throws unless these are options and a response, name is the helper that was used
 * @private
 * @sig checkArguments : (String, Object, Response) -> undefined
 */
function checkArguments (name, options, response) {
  const args = name === 'withCookie' ? '{ name: \'theme\', value: \'dark\' }' : '{ name: \'theme\' }'

  if (options === null || typeof options !== 'object') {
    throw _mistake({
      code: 'OCTORIS_INVALID_COOKIE',
      problem: `I need an object with options for ${name}, but I got ${_describe(options)}.`,
      example: `${name}(${args}, response)`
    })
  }

  if (!Number.isInteger(response?.status)) {
    const isPromise = typeof response?.then === 'function'

    throw _mistake({
      code: 'OCTORIS_NO_RESPONSE',
      problem: `I need a response for ${name}, but I got ${_describe(response)}.`,
      example: `${name}(${args}, ${isPromise ? 'await handler(request)' : 'send(200, \'Hello!\')'})`,
      hint: isPromise ? 'Is there an await missing? Handlers can be async, so middleware has to wait for them.' : undefined
    })
  }
}

/**
 * Checks if a header sets cookies, a response made by hand can have its name in any case
 * @private
 * @sig isCookie : String -> Boolean
 */
function isCookie (name) {
  return name.toLowerCase() === 'set-cookie'
}

/**
 * Adds a cookie to the ones a response already has
 * @private
 * @sig addCookie : (String, Response) -> Response
 */
function addCookie (cookie, response) {
  const headers = Object.entries(response.headers ?? {})
  const cookies = headers.filter(([name]) => isCookie(name)).flatMap(([, value]) => value ?? [])

  return {
    ...response,
    headers: { ...Object.fromEntries(headers.filter(([name]) => !isCookie(name))), 'set-cookie': [...cookies, cookie] }
  }
}

/**
 * Sets a cookie, next to any others the response already has. Scripts can not read it,
 * it needs https, and most requests started by other websites do not have it, unless the options say otherwise
 * @public
 * @function
 * @type {{ (options: NewCookie, response: OctorisResponse): OctorisResponse, (options: NewCookie): (response: OctorisResponse) => OctorisResponse }}
 * @category Cookies
 * @sig withCookie : Cookie -> Response -> Response
 * @param {NewCookie} options The name and value, and optionally maxAge in seconds, path, domain,
 *   httpOnly, secure and sameSite
 * @param {OctorisResponse} response The response to add it to
 * @returns {OctorisResponse} A new response, the original is left alone
 * @example
 * withCookie({ name: 'theme', value: 'dark', maxAge: 3600 }, redirect(303, '/'))
 */
export const withCookie = _curry2(function withCookie (options, response) {
  checkArguments('withCookie', options, response)

  return addCookie(toHeader(options), response)
})

/**
 * Removes a cookie from the browser. Use the same options as when it was set,
 * because browsers see a cookie with another path or domain as a different one
 * @public
 * @function
 * @type {{ (options: CookieOptions, response: OctorisResponse): OctorisResponse, (options: CookieOptions): (response: OctorisResponse) => OctorisResponse }}
 * @category Cookies
 * @sig withoutCookie : Cookie -> Response -> Response
 * @param {CookieOptions} options The name, and any other options it was set with
 * @param {OctorisResponse} response The response to add it to
 * @returns {OctorisResponse} A new response, the original is left alone
 * @example
 * withoutCookie({ name: 'theme' }, redirect(303, '/'))
 */
export const withoutCookie = _curry2(function withoutCookie (options, response) {
  checkArguments('withoutCookie', options, response)

  return addCookie(toHeader({ ...options, value: '', maxAge: 0 }), response)
})
