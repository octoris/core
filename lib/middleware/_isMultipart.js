/**
 * Checks if a request has a form that can hold files
 * @private
 * @sig _isMultipart : Headers -> Boolean
 */
export function _isMultipart (headers) {
  return /^\s*multipart\/form-data\s*(?:;|$)/i.test(headers['content-type'])
}
