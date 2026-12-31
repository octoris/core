import { _isHtml } from './_toHtml.js'

const longest = 40

/**
 * Describes a value in plain words, to tell a developer what we got
 * @private
 * @sig _describe : a -> String
 */
export function _describe (value) {
  if (value === null || value === undefined) {
    return String(value)
  }

  if (Array.isArray(value)) {
    return 'a list'
  }

  if (_isHtml(value)) {
    return 'a piece of html'
  }

  if (typeof value.then === 'function') {
    return 'a promise'
  }

  switch (typeof value) {
    case 'string':
      return `the string ${JSON.stringify(value.length > longest ? `${value.slice(0, longest)}...` : value)}`
    case 'number':
      return `the number ${value}`
    case 'boolean':
      return String(value)
    case 'object':
      if (typeof value.handler === 'function' && typeof value.path === 'string') {
        return `the route ${value.method} ${value.path}`
      }

      return Number.isInteger(value.status) ? 'a response' : 'an object'
    default:
      return `a ${typeof value}`
  }
}
