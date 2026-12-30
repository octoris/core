/**
 * Describes a route as plain data, nothing is registered or run here
 * @private
 * @param {String} method The http method the route answers to
 * @returns {Function} A function that takes a path and a handler, and gives back a route
 */
const route = method => (path, handler) => {
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw new TypeError(`${method} route path must be a string starting with "/"`)
  }

  if (typeof handler !== 'function') {
    throw new TypeError(`${method} ${path} handler must be a function`)
  }

  return { method, path, handler }
}

/**
 * Joins a group prefix to a route path, the root path of a group is the prefix itself
 * @private
 * @param {String} prefix The group prefix
 * @param {String} path The route path
 * @returns {String} The full path
 */
const joinPath = (prefix, path) => {
  const base = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix

  return path === '/' ? base || '/' : base + path
}

/**
 * Puts a list of routes under a shared path prefix
 * @public
 * @param {String} prefix The path to put in front of every route
 * @param {Array} routes The routes to prefix
 * @returns {Array} A new list of routes, the originals are left alone
 */
const group = (prefix, routes) => {
  if (typeof prefix !== 'string' || !prefix.startsWith('/')) {
    throw new TypeError('group prefix must be a string starting with "/"')
  }

  return routes.map(r => ({ ...r, path: joinPath(prefix, r.path) }))
}

module.exports = {
  DELETE: route('DELETE'),
  GET: route('GET'),
  HEAD: route('HEAD'),
  OPTIONS: route('OPTIONS'),
  PATCH: route('PATCH'),
  POST: route('POST'),
  PUT: route('PUT'),
  TRACE: route('TRACE'),
  group
}
