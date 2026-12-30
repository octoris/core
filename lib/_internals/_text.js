import { send, withHeaders } from '../responses.js'

/**
 * Describes a plain text response, used for the answers the framework gives by itself
 * @private
 * @sig _text : (Number, String) -> Response
 */
export function _text (status, body) {
  return withHeaders({ 'content-type': 'text/plain; charset=utf-8' }, send(status, body))
}
