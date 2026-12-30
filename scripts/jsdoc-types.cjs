/**
 * A plugin for jsdoc, which can not read the TypeScript types in our comments.
 * This makes them simpler while the docs are built, the files themselves are not changed.
 */

const comments = /\/\*\*[\s\S]*?\*\//g

// Overloads have a comment for each way to call a function, the first one has everything
const overloads = /(\/\*\*(?:(?!\*\/)[\s\S])*?@overload(?:(?!\*\/)[\s\S])*?\*\/)(?:\s*\/\*\*(?:(?!\*\/)[\s\S])*?\*\/)+/g

/**
 * Finds where the type that starts at an index ends, types can have more braces in them
 * @private
 * @sig findEnd : (String, Number) -> Number
 */
function findEnd (text, start) {
  let depth = 0

  for (let i = start; i < text.length; i++) {
    depth += { '{': 1, '}': -1 }[text[i]] ?? 0

    if (depth === 0) {
      return i
    }
  }

  return -1
}

/**
 * Gives a type a name that jsdoc knows
 * @private
 * @sig simplify : String -> String
 */
function simplify (type) {
  if (type.includes('=>')) {
    return 'Function'
  }

  return type.startsWith('{') ? 'Object' : type.replace(/^Handler<.*>$/, 'Handler')
}

/**
 * Simplifies the type on one line of a comment
 * @private
 * @sig simplifyLine : String -> String
 */
function simplifyLine (line) {
  const start = /^\s*\* @(?:param|returns) \{/.exec(line)?.[0].length - 1
  const end = start ? findEnd(line, start) : -1

  return end === -1 ? line : `${line.slice(0, start)}{${simplify(line.slice(start + 1, end))}}${line.slice(end + 1)}`
}

/**
 * Rewrites one comment. The ones that are not about a function are left out, those have no tags
 * or only import types, and jsdoc would think they describe the next thing in the file
 * @private
 * @sig rewrite : String -> String
 */
function rewrite (comment) {
  if (comment.includes('@import') || !/^\s*\* @/m.test(comment)) {
    return ''
  }

  return comment
    .split('\n')
    .filter(line => !/^\s*\* @(?:type|overload|template)\b/.test(line))
    .map(simplifyLine)
    .join('\n')
}

exports.handlers = {
  beforeParse (event) {
    if (event.filename.endsWith('.js')) {
      event.source = event.source.replace(overloads, '$1').replace(comments, rewrite)
    }
  }
}
