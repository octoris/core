import { _describe } from '../_internals/_describe.js'
import { _mistake } from '../_internals/_mistake.js'

/**
 * Finds the first param in a path that a check is true for
 * @private
 * @sig findParam : ((String -> Boolean), String) -> String | undefined
 */
function findParam (check, path) {
  return path.split('/').find(segment => segment.startsWith(':') && check(segment))
}

/**
 * Checks if the name of a param has something in it that is not allowed
 * @private
 * @sig isOddParam : String -> Boolean
 */
function isOddParam (segment) {
  return !/^:[\p{L}\p{N}_$-]+$/u.test(segment)
}

/**
 * Everything that can be wrong with a path, the first rule that is broken gets explained.
 * The name is what the path belongs to, like GET or group.
 *
 * Rule :
 *   { isBroken : String -> Boolean
 *   , problem : (String, String) -> String
 *   , example : String -> String
 *   , hint : String | undefined
 *   }
 * @private
 */
const rules = [
  {
    isBroken: path => typeof path !== 'string' || !path.startsWith('/'),
    problem: (name, path) => `I need a path that starts with "/" for ${name}, but I got ${_describe(path)}.`,
    example: path => typeof path === 'string' && path ? `/${path}` : '/users'
  },
  {
    isBroken: path => findParam(segment => segment === ':', path) !== undefined,
    problem: (name, path) => `The path ${path} for ${name} has a ":" without a name after it.`,
    example: () => '/users/:id',
    hint: 'The name is how you find the value later, like request.params.id'
  },
  {
    isBroken: path => findParam(segment => segment.endsWith('?'), path) !== undefined,
    problem: (name, path) => `The path ${path} for ${name} has an optional param, and I only know params that are always there.`,
    example: () => 'GET(\'/users\', listUsers)\nGET(\'/users/:id\', getUser)',
    hint: 'Use two routes, one with the param and one without it. They can share a handler.'
  },
  {
    isBroken: path => findParam(isOddParam, path) !== undefined,
    problem: (name, path) => `The path ${path} for ${name} has a param I do not understand: ${findParam(isOddParam, path)}`,
    example: () => '/users/:id',
    hint: 'A param is everything between two slashes, and its name can use letters, numbers, "_", "-" and "$". ' +
      'Anything more specific can be checked in your handler.'
  },
  {
    isBroken: path => /[?#]/.test(path),
    problem: (name, path) => `The path ${path} for ${name} has a "?" or "#" in it, so it would never match a request.`,
    example: path => path.replace(/[?#].*/, ''),
    hint: 'Your handler can read what comes after the "?" from request.query'
  },
  {
    isBroken: path => path.includes('//'),
    problem: (name, path) => `The path ${path} for ${name} has two slashes in a row, so it would never match a normal request.`,
    example: path => path.replace(/\/+/g, '/')
  },
  {
    // The only good place is right after the last slash
    isBroken: path => path.replace(/\/\*\/?$/, '').includes('*'),
    problem: (name, path) => `The path ${path} for ${name} has a "*" in a place I do not understand.`,
    example: () => '/files/*',
    hint: 'A "*" matches the whole rest of a path, so it has to come last and right after a slash.'
  },
  {
    isBroken: path => /%[0-9a-f]{2}/i.test(path),
    problem: (name, path) => `The path ${path} for ${name} is url encoded, but I compare paths after decoding them.`,
    example: () => '/café',
    hint: 'Write the path the way a person would read it, without any encoding.'
  }
]

/**
 * Throws when a path could never match a request, name is what the path belongs to
 * @private
 * @sig _checkPath : (String, String) -> undefined
 */
export function _checkPath (name, path) {
  const broken = rules.find(({ isBroken }) => isBroken(path))

  if (broken) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: broken.problem(name, path),
      example: broken.example(path),
      hint: broken.hint
    })
  }
}
