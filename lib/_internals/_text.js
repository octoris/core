import { send, withHeaders } from '../responses/responses.js'

/**
 * Describes a plain text response, used for the answers the framework gives by itself.
 * The reason tells middleware that this did not come from a handler, so an app can show it in its own way.
 * @private
 * @sig _text : (Number, String) -> Response
 */
export function _text (status, reason) {
  return { ...withHeaders({ 'content-type': 'text/plain; charset=utf-8' }, send(status, reason)), reason }
}
