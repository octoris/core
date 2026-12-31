import { _describe } from '../_internals/_describe.js'
import { _mistake } from '../_internals/_mistake.js'

/**
 * Reads the limit from the options of middleware that reads a body, throws when they are not usable.
 * The name and handler are for the example, fallback is the limit when there is none
 * @private
 * @sig _readLimit : ({ name : String, handler : String, fallback : Number }, Object) -> Number
 */
export function _readLimit ({ name, handler, fallback }, options) {
  if (options === null || typeof options !== 'object') {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need an object with options for ${name}, but I got ${_describe(options)}.`,
      example: `${name}({}, ${handler})`,
      hint: typeof options === 'function' ? 'The options come first, use {} when you do not need any.' : undefined
    })
  }

  const { limit = fallback } = options

  if (!Number.isInteger(limit) || limit < 1) {
    throw _mistake({
      code: 'OCTORIS_INVALID_OPTIONS',
      problem: `I need a whole number of bytes for the limit of ${name}, but I got ${_describe(limit)}.`,
      example: `${name}({ limit: 1_000_000 }, ${handler})`,
      hint: 'A million bytes is 1 MB.'
    })
  }

  return limit
}
