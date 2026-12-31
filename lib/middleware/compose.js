import { _curry2 } from '../_internals/_curry2.js'
import { _describe } from '../_internals/_describe.js'
import { _flatRoutes } from '../_internals/_flatRoutes.js'
import { _mistake } from '../_internals/_mistake.js'

/**
 * @import { AddedByAll, AnyMiddleware, Middleware, Route, RouteList } from '../types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Middleware : Handler -> Handler
 */

const examples = {
  compose: 'compose(withLogging, withBody({}))',
  wrap: 'wrap(withLogging, [\n  GET(\'/\', home)\n])'
}

/**
 * Guesses what went wrong when middleware is not a function
 * @private
 * @sig middlewareHint : (String, a) -> String | undefined
 */
function middlewareHint (name, middleware) {
  if (middleware === undefined) {
    return 'Is the middleware imported, and is its name spelled the same as where it was made?'
  }

  if (Array.isArray(middleware)) {
    return name === 'compose'
      ? 'Leave out the [ and ], or use compose(...list) when you have a list.'
      : 'The middleware comes first, and then the routes. Use compose to turn several into one.'
  }
}

/**
 * Throws when something can not be middleware, name is the function it was given to
 * @private
 * @sig checkMiddleware : (String, a) -> undefined
 */
function checkMiddleware (name, middleware) {
  if (typeof middleware !== 'function') {
    throw _mistake({
      code: 'OCTORIS_INVALID_MIDDLEWARE',
      problem: `I need middleware for ${name}, but I got ${_describe(middleware)}.`,
      example: examples[name],
      hint: middlewareHint(name, middleware)
    })
  }
}

/**
 * Wraps a handler, and makes sure that the result is still a handler
 * @private
 * @sig apply : (String, Middleware, Handler) -> Handler
 */
function apply (name, middleware, handler) {
  const wrapped = middleware(handler)

  if (typeof wrapped !== 'function') {
    const label = middleware.name ? `The middleware ${middleware.name}` : 'One of the middleware'

    throw _mistake({
      code: 'OCTORIS_INVALID_MIDDLEWARE',
      problem: `${label} in ${name} has to give back a handler, but it gave back ${_describe(wrapped)}.`,
      example: 'function withLogging (handler) {\n  return async request => {\n    console.log(request.path)\n\n    return handler(request)\n  }\n}',
      hint: typeof wrapped?.then === 'function'
        ? 'Only the function inside of it can be async, not the middleware itself.'
        : 'Middleware gets a handler and returns a new one. Did a handler end up in here, or is a return missing?'
    })
  }

  return wrapped
}

/**
 * Turns several middleware into one, they run in the order you write them
 * @public
 * @category Middleware
 * @sig compose : ...Middleware -> Middleware
 * @template {ReadonlyArray<AnyMiddleware>} List
 * @param {List} middleware The middleware to combine, the first one is the first to get the request
 * @returns {Middleware<AddedByAll<List>>} Middleware that does all of it
 * @example
 * const withDefaults = compose(withLogging, requireUser, withBody({}))
 *
 * // The same as withLogging(requireUser(withBody({})(createPost)))
 * POST('/posts', withDefaults(createPost))
 */
export function compose (...middleware) {
  middleware.forEach(item => checkMiddleware('compose', item))

  return function composed (handler) {
    if (typeof handler !== 'function') {
      throw _mistake({
        code: 'OCTORIS_INVALID_HANDLER',
        problem: `I need a handler for the middleware made by compose, but I got ${_describe(handler)}.`,
        example: 'const withDefaults = compose(withLogging, withBody({}))\n\nPOST(\'/users\', withDefaults(createUser))'
      })
    }

    return middleware.reduceRight((inner, item) => apply('compose', item, inner), /** @type {any} */ (handler))
  }
}

/**
 * Wraps the handler of every route in a list with middleware. The list can have groups in it.
 * A route that should not have the middleware goes next to it, instead of inside
 * @public
 * @function
 * @type {{ (middleware: AnyMiddleware, routes: RouteList): Route[], (middleware: AnyMiddleware): (routes: RouteList) => Route[] }}
 * @category Middleware
 * @sig wrap : Middleware -> Route[] -> Route[]
 * @param {Middleware} middleware The middleware to use, compose turns several into one
 * @param {RouteList} routes The routes to wrap
 * @returns {Route[]} A new list of routes, the originals are left alone
 * @example
 * const app = router([
 *   GET('/', home),
 *   wrap(requireUser, [
 *     GET('/account', account),
 *     group('/posts', postRoutes)
 *   ])
 * ])
 */
export const wrap = _curry2(function wrap (middleware, routes) {
  checkMiddleware('wrap', middleware)

  return _flatRoutes('wrap', routes).map(route => ({ ...route, handler: apply('wrap', middleware, route.handler) }))
})
