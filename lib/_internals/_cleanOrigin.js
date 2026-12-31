/**
 * Writes an origin the way browsers do, without a path and with a normal port left out.
 * Gives back undefined when it does not look like an origin at all.
 * @private
 * @sig _cleanOrigin : String -> String | undefined
 */
export function _cleanOrigin (origin) {
  const url = URL.parse(origin)

  // Apps can have their own kind of origin, like capacitor://localhost
  return url?.host ? `${url.protocol}//${url.host}` : undefined
}
