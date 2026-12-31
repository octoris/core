import { _describe } from '../_internals/_describe.js'
import { _mistake } from '../_internals/_mistake.js'
import { _text } from '../_internals/_text.js'
import { withHeaders } from '../responses/responses.js'
import { buildTree, match } from './tree.js'

/**
 * @import { App, RouteList, RouterOptions } from '../types.js'
 */

/**
 * Types used in the signatures below:
 *
 * Request :
 *   { method : String
 *   , path : String
 *   , params : Object
 *   , query : Object
 *   , headers : Object
 *   , raw : IncomingMessage
 *   }
 *
 * Handler : Request -> Response | Promise Response
 */

/**
 * The default for notFound
 * @private
 * @sig sayNotFound : Request -> Response
 */
function sayNotFound ({ path }) {
  return _text(404, `Unable to find ${path}`)
}

/**
 * Finds the notFound handler in the options, throws when they are not usable
 * @private
 * @sig findNotFound : { notFound : Handler } -> Handler
 */
function findNotFound (options) {
  if (options === null || typeof options !== 'object') {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need an object with options for router, but I got ${_describe(options)}.`,
      example: 'router([\n  GET(\'/\', home)\n], { notFound: page })',
      hint: typeof options === 'function' ? 'Is this the handler for notFound? Then put it in an object, like { notFound: handler }' : undefined
    })
  }

  const { notFound = sayNotFound } = options

  if (typeof notFound !== 'function') {
    throw _mistake({
      code: 'OCTORIS_INVALID_HANDLER',
      problem: `I need a handler for notFound, but I got ${_describe(notFound)}.`,
      example: 'router(routes, {\n  notFound: request => send(404, \'Nothing to see here\')\n})',
      hint: Number.isInteger(notFound?.status) ? 'It looks like the handler was already called. Give me the function itself, and I will call it when it is needed.' : undefined
    })
  }

  return notFound
}

/**
 * Turns a list of routes into one handler that sends each request to the right route.
 * The result is a normal handler, so it can be wrapped in middleware or called in a test.
 * @public
 * @category Routes
 * @sig router : (Route[], { notFound : Handler }) -> Handler
 * @param {RouteList} routes Routes and groups made by the route helpers, in any order
 * @param {RouterOptions} [options] The notFound option is a handler for requests no route has a path for
 * @returns {App} A handler for the whole app
 * @example
 * const app = router([
 *   GET('/', home),
 *   group('/users', [
 *     GET('/:id', getUser)
 *   ])
 * ])
 */
export function router (routes, options = {}) {
  const tree = buildTree(routes)
  const notFound = findNotFound(options)

  return async function app (request) {
    const result = match(tree, request.method, request.path)

    switch (result.type) {
      case 'found':
        return result.handler({ ...request, params: result.params })
      case 'wrongMethod':
        return withHeaders({ allow: result.allow.join(', ') }, _text(405, `${request.method} is not allowed here`))
      case 'badPath':
        return _text(400, 'The path is not encoded correctly')
      default:
        return notFound({ ...request, params: {} })
    }
  }
}
