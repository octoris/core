import { _describe } from './_describe.js'
import { _mistake } from './_mistake.js'

/**
 * @import { Route } from '../types.js'
 */

const examples = {
  group: 'group(\'/users\', [\n  GET(\'/\', listUsers)\n])',
  router: 'router([\n  GET(\'/\', home),\n  group(\'/users\', userRoutes)\n])',
  wrap: 'wrap(requireUser, [\n  GET(\'/account\', account)\n])'
}

/**
 * Checks if a value is a route, made by a route helper or by hand
 * @private
 * @sig isRoute : a -> Boolean
 */
function isRoute (value) {
  return typeof value?.method === 'string' && typeof value.path === 'string' && typeof value.handler === 'function'
}

/**
 * Turns lists inside of lists into one list of routes, so groups can be used as they are.
 * Throws when something in there is not a route, name is the function the list was given to.
 * @private
 * @sig _flatRoutes : (String, a) -> Route[]
 * @param {string} name
 * @param {any} routes
 * @returns {Route[]}
 */
export function _flatRoutes (name, routes) {
  const example = examples[name]

  if (!Array.isArray(routes)) {
    throw _mistake({
      code: 'OCTORIS_INVALID_ROUTES',
      problem: `I need a list of routes for ${name}, but I got ${_describe(routes)}.`,
      example,
      hint: isRoute(routes) ? 'Put [ and ] around your routes, even when there is only one.' : undefined
    })
  }

  return routes.flatMap((item, index) => {
    if (Array.isArray(item)) {
      return _flatRoutes(name, item)
    }

    if (!isRoute(item)) {
      throw _mistake({
        code: 'OCTORIS_INVALID_ROUTES',
        problem: `Everything in the list for ${name} has to be a route, but item ${index + 1} is ${_describe(item)}.`,
        example,
        hint: item === undefined || item === false || item === null
          ? 'To leave a route out sometimes, use an empty list, like: isDev ? GET(\'/debug\', debug) : []'
          : undefined
      })
    }

    return [item]
  })
}
