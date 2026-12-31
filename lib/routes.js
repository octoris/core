import { _checkPath } from './_internals/_checkPath.js'
import { _describe } from './_internals/_describe.js'
import { _flatRoutes } from './_internals/_flatRoutes.js'
import { _mistake } from './_internals/_mistake.js'

/**
 * @import { Handler, Route, RouteHelper, RouteList } from './types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Handler : Request -> Response
 * Route : { method : String, path : String, handler : Handler }
 */

/**
 * Guesses what went wrong when a handler is not a function
 * @private
 * @sig handlerHint : a -> String | undefined
 */
function handlerHint (handler) {
  if (handler === undefined) {
    return 'Is the handler imported, and is its name spelled the same as where it was made?'
  }

  if (Number.isInteger(handler?.status) || typeof handler?.then === 'function') {
    return 'It looks like the handler was already called. Give me the function itself, and I will call it for every request.'
  }
}

/**
 * Describes a route as plain data, nothing is registered or run here
 * @private
 * @sig route : String -> (String, Handler) -> Route
 * @param {String} method The http method the route answers to
 * @returns {RouteHelper} A function that takes a path and a handler, and gives back a route
 */
function route (method) {
  return function (path, handler) {
    _checkPath(method, path)

    if (typeof handler !== 'function') {
      throw _mistake({
        code: 'OCTORIS_INVALID_HANDLER',
        problem: `I need a function to handle ${method} ${path}, but I got ${_describe(handler)}.`,
        example: `${method}('${path}', request => send(200, 'Hello!'))`,
        hint: handlerHint(handler)
      })
    }

    return { method, path, handler }
  }
}

/**
 * Joins a group prefix to a route path, the root path of a group is the prefix itself
 * @private
 * @sig joinPath : (String, String) -> String
 * @param {String} prefix The group prefix
 * @param {String} path The route path
 * @returns {String} The full path
 */
function joinPath (prefix, path) {
  const base = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix

  return path === '/' ? base || '/' : base + path
}

/**
 * Puts a list of routes under a shared path prefix. The list can have other groups in it.
 * @public
 * @category Routes
 * @sig group : (String, Route[]) -> Route[]
 * @param {String} prefix The path to put in front of every route
 * @param {RouteList} routes The routes to prefix
 * @returns {Route[]} A new list of routes, the originals are left alone
 * @example
 * // GET /users and GET /users/:id
 * group('/users', [
 *   GET('/', listUsers),
 *   GET('/:id', getUser)
 * ])
 */
export function group (prefix, routes) {
  _checkPath('group', prefix)

  return _flatRoutes('group', routes).map(r => ({ ...r, path: joinPath(prefix, r.path) }))
}

/**
 * Makes a route for GET requests, it answers HEAD requests as well.
 * Nothing runs yet, a route is plain data that you give to router
 * @public
 * @function
 * @type {RouteHelper}
 * @category Routes
 * @sig GET : (String, Handler) -> Route
 * @param {String} path The path to match, `:name` matches one part and a `*` at the end matches the rest
 * @param {Handler} handler Takes the request, and returns a response
 * @returns {Route} The route as plain data
 * @example
 * GET('/', () => send(200, 'Hello!'))
 * GET('/users/:id', ({ params }) => json(200, { id: params.id }))
 */
export const GET = route('GET')

/**
 * Makes a route for POST requests, it is used the same way as GET
 * @public
 * @function
 * @type {RouteHelper}
 * @category Routes
 * @sig POST : (String, Handler) -> Route
 * @param {String} path The path to match
 * @param {Handler} handler Takes the request, and returns a response
 * @returns {Route} The route as plain data
 */
export const POST = route('POST')

/**
 * Makes a route for PUT requests, it is used the same way as GET
 * @public
 * @function
 * @type {RouteHelper}
 * @category Routes
 * @sig PUT : (String, Handler) -> Route
 * @param {String} path The path to match
 * @param {Handler} handler Takes the request, and returns a response
 * @returns {Route} The route as plain data
 */
export const PUT = route('PUT')

/**
 * Makes a route for PATCH requests, it is used the same way as GET
 * @public
 * @function
 * @type {RouteHelper}
 * @category Routes
 * @sig PATCH : (String, Handler) -> Route
 * @param {String} path The path to match
 * @param {Handler} handler Takes the request, and returns a response
 * @returns {Route} The route as plain data
 */
export const PATCH = route('PATCH')

/**
 * Makes a route for DELETE requests, it is used the same way as GET
 * @public
 * @function
 * @type {RouteHelper}
 * @category Routes
 * @sig DELETE : (String, Handler) -> Route
 * @param {String} path The path to match
 * @param {Handler} handler Takes the request, and returns a response
 * @returns {Route} The route as plain data
 */
export const DELETE = route('DELETE')

/**
 * Makes a route for HEAD requests, it is used the same way as GET. You only need this when it should differ from GET
 * @public
 * @function
 * @type {RouteHelper}
 * @category Routes
 * @sig HEAD : (String, Handler) -> Route
 * @param {String} path The path to match
 * @param {Handler} handler Takes the request, and returns a response
 * @returns {Route} The route as plain data
 */
export const HEAD = route('HEAD')

/**
 * Makes a route for OPTIONS requests, it is used the same way as GET
 * @public
 * @function
 * @type {RouteHelper}
 * @category Routes
 * @sig OPTIONS : (String, Handler) -> Route
 * @param {String} path The path to match
 * @param {Handler} handler Takes the request, and returns a response
 * @returns {Route} The route as plain data
 */
export const OPTIONS = route('OPTIONS')

/**
 * Makes a route for TRACE requests, it is used the same way as GET
 * @public
 * @function
 * @type {RouteHelper}
 * @category Routes
 * @sig TRACE : (String, Handler) -> Route
 * @param {String} path The path to match
 * @param {Handler} handler Takes the request, and returns a response
 * @returns {Route} The route as plain data
 */
export const TRACE = route('TRACE')
