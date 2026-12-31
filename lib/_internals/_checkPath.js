import { _describe } from './_describe.js'
import { _mistake } from './_mistake.js'

const paramName = /^[\p{L}\p{N}_$-]+$/u

/**
 * Throws when a param could not work, name is what the path belongs to
 * @private
 * @sig checkParam : (String, String, String) -> undefined
 */
function checkParam (name, path, segment) {
  if (segment === ':') {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `The path ${path} for ${name} has a ":" without a name after it.`,
      example: '/users/:id',
      hint: 'The name is how you find the value later, like request.params.id'
    })
  }

  if (segment.endsWith('?')) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `The path ${path} for ${name} has an optional param, and I only know params that are always there.`,
      example: 'GET(\'/users\', listUsers)\nGET(\'/users/:id\', getUser)',
      hint: 'Use two routes, one with the param and one without it. They can share a handler.'
    })
  }

  if (!paramName.test(segment.slice(1))) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `The path ${path} for ${name} has a param I do not understand: ${segment}`,
      example: '/users/:id',
      hint: 'A param is everything between two slashes, and its name can use letters, numbers, "_", "-" and "$". ' +
        'Anything more specific can be checked in your handler.'
    })
  }
}

/**
 * Throws when a path could never match a request, name is what the path belongs to
 * @private
 * @sig _checkPath : (String, String) -> undefined
 */
export function _checkPath (name, path) {
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `I need a path that starts with "/" for ${name}, but I got ${_describe(path)}.`,
      example: typeof path === 'string' && path ? `/${path}` : '/users'
    })
  }

  const segments = path.split('/').slice(1)

  segments.filter(s => s.startsWith(':')).forEach(s => checkParam(name, path, s))

  if (/[?#]/.test(path)) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `The path ${path} for ${name} has a "?" or "#" in it, so it would never match a request.`,
      example: path.replace(/[?#].*/, ''),
      hint: 'Your handler can read what comes after the "?" from request.query'
    })
  }

  if (path.includes('//')) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `The path ${path} for ${name} has two slashes in a row, so it would never match a normal request.`,
      example: path.replace(/\/+/g, '/')
    })
  }

  if (segments.some((s, i) => s.includes('*') && (s !== '*' || segments.slice(i + 1).some(Boolean)))) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `The path ${path} for ${name} has a "*" in a place I do not understand.`,
      example: '/files/*',
      hint: 'A "*" matches the whole rest of a path, so it has to come last and right after a slash.'
    })
  }

  if (/%[0-9a-f]{2}/i.test(path)) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `The path ${path} for ${name} is url encoded, but I compare paths after decoding them.`,
      example: '/café',
      hint: 'Write the path the way a person would read it, without any encoding.'
    })
  }
}
