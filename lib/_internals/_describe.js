import { _isHtml } from './_toHtml.js'

const longest = 40

/**
 * Shows the start of a string, with quotes around it
 * @private
 * @sig quote : String -> String
 */
function quote (text) {
  return JSON.stringify(text.length > longest ? `${text.slice(0, longest)}...` : text)
}

/**
 * Checks if a value looks like a route
 * @private
 * @sig isRoute : a -> Boolean
 */
function isRoute (value) {
  return typeof value.handler === 'function' && typeof value.path === 'string'
}

/**
 * How to describe each kind of value, the first one that matches is used
 * @sig kinds : [a -> Boolean, a -> String][]
 * @type {[(value: any) => boolean, (value: any) => string][]}
 */
const kinds = [
  [value => value === null || value === undefined, String],
  [value => typeof value === 'boolean', String],
  [value => typeof value === 'number', value => `the number ${value}`],
  [value => typeof value === 'string', value => `the string ${quote(value)}`],
  [Array.isArray, () => 'a list'],
  [_isHtml, () => 'a piece of html'],
  [value => typeof value.then === 'function', () => 'a promise'],
  [value => typeof value !== 'object', value => `a ${typeof value}`],
  [isRoute, value => `the route ${value.method} ${value.path}`],
  [value => Number.isInteger(value.status), () => 'a response']
]

/**
 * Describes a value in plain words, to tell a developer what we got
 * @private
 * @sig _describe : a -> String
 */
export function _describe (value) {
  const [, describe] = kinds.find(([matches]) => matches(value)) ?? []

  return describe ? describe(value) : 'an object'
}
