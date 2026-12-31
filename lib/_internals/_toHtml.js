// Data from a user can look like anything, but it can never have this symbol
const marker = Symbol('html')

/**
 * Marks text as html that is safe to use as it is
 * @private
 * @sig _toHtml : String -> Html
 */
export function _toHtml (html) {
  return Object.freeze({ html, toString: () => html, [marker]: true })
}

/**
 * Checks if a value is html made by Octoris
 * @private
 * @sig _isHtml : a -> Boolean
 */
export function _isHtml (value) {
  return value?.[marker] === true
}
