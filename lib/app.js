import { send, withHeaders } from './responses.js'
import { buildTree, match } from './tree.js'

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
 * Describes a plain text response
 * @private
 * @sig text : (Number, String) -> Response
 */
function text (status, body) {
  return withHeaders({ 'content-type': 'text/plain; charset=utf-8' }, send(status, body))
}

/**
 * Turns a list of routes into one handler that sends each request to the right route.
 * The result is a normal handler, so it can be wrapped in middleware or called in a test.
 * @public
 * @sig router : Route[] -> Handler
 * @param {Array} routes Routes made by the route helpers, in any order
 * @returns {Function} A handler for the whole app
 */
export function router (routes) {
  const tree = buildTree(routes)

  return async function app (request) {
    const result = match(tree, request.method, request.path)

    switch (result.type) {
      case 'found':
        return result.handler({ ...request, params: result.params })
      case 'wrongMethod':
        return withHeaders({ allow: result.allow.join(', ') }, text(405, `${request.method} is not allowed here`))
      case 'badPath':
        return text(400, 'The path is not encoded correctly')
      default:
        return text(404, `Unable to find ${request.path}`)
    }
  }
}
