/**
 * Types used in the signatures below:
 *
 * Handler : Request -> Response
 * Route : { method : String, path : String, handler : Handler }
 */

/**
 * Describes a route as plain data, nothing is registered or run here
 * @private
 * @sig route : String -> (String, Handler) -> Route
 * @param {String} method The http method the route answers to
 * @returns {Function} A function that takes a path and a handler, and gives back a route
 */
function route (method) {
  return function (path, handler) {
    if (typeof path !== 'string' || !path.startsWith('/')) {
      throw new TypeError(`${method} route path must be a string starting with "/"`)
    }

    if (typeof handler !== 'function') {
      throw new TypeError(`${method} ${path} handler must be a function`)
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
 * Puts a list of routes under a shared path prefix
 * @public
 * @sig group : (String, Route[]) -> Route[]
 * @param {String} prefix The path to put in front of every route
 * @param {Array} routes The routes to prefix
 * @returns {Array} A new list of routes, the originals are left alone
 */
export function group (prefix, routes) {
  if (typeof prefix !== 'string' || !prefix.startsWith('/')) {
    throw new TypeError('group prefix must be a string starting with "/"')
  }

  return routes.map(r => ({ ...r, path: joinPath(prefix, r.path) }))
}

export const DELETE = route('DELETE')
export const GET = route('GET')
export const HEAD = route('HEAD')
export const OPTIONS = route('OPTIONS')
export const PATCH = route('PATCH')
export const POST = route('POST')
export const PUT = route('PUT')
export const TRACE = route('TRACE')
