/**
 * Checks if a request came with a body
 * @private
 * @sig _hasBody : Headers -> Boolean
 */
export function _hasBody (headers) {
  return headers['transfer-encoding'] !== undefined || Number(headers['content-length'] ?? 0) > 0
}
