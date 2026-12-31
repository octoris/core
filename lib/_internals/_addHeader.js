/**
 * Adds a value to a header that can have several, and keeps the ones it already has.
 * A response made by hand can have the name in any case.
 * @private
 * @sig _addHeader : (String, String, Response) -> Response
 */
export function _addHeader (name, value, response) {
  const headers = Object.entries(response.headers ?? {})
  const [same, others] = [true, false].map(wanted => headers.filter(([key]) => (key.toLowerCase() === name) === wanted))
  const values = same.flatMap(([, existing]) => existing ?? [])

  return { ...response, headers: { ...Object.fromEntries(others), [name]: [...values, value] } }
}
