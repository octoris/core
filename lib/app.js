import { _text } from './_internals/_text.js'
import { withHeaders } from './responses.js'
import { buildTree, match } from './tree.js'

/**
 * @import { App, RouteList } from './types.js'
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
 * Turns a list of routes into one handler that sends each request to the right route.
 * The result is a normal handler, so it can be wrapped in middleware or called in a test.
 * @public
 * @category Routes
 * @sig router : Route[] -> Handler
 * @param {RouteList} routes Routes and groups made by the route helpers, in any order
 * @returns {App} A handler for the whole app
 * @example
 * const app = router([
 *   GET('/', home),
 *   group('/users', [
 *     GET('/:id', getUser)
 *   ])
 * ])
 */
export function router (routes) {
  const tree = buildTree(routes)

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
        return _text(404, `Unable to find ${request.path}`)
    }
  }
}
