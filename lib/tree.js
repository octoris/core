import { _checkPath } from './_internals/_checkPath.js'
import { _flatRoutes } from './_internals/_flatRoutes.js'
import { _mistake } from './_internals/_mistake.js'

/**
 * @import { RouteList } from './types.js'
 */

/**
 * The route tree. Every node covers one segment of a path (the text between slashes).
 * Nodes are never changed once built, adding a route gives back a new tree.
 *
 * Types used in the signatures below:
 *
 * Methods : Map String Leaf
 * Param : { name : String, index : Number }
 * Leaf : { method : String, path : String, handler : Handler, params : Param[] }
 *
 * Node :
 *   { statics : Map String Node  -- children for exact segments
 *   , param : Node | null -- child for a `:name` segment
 *   , wildcard : Methods -- routes with a trailing `*`
 *   , methods : Methods -- routes that end at this node
 *   }
 *
 * Match :
 *   { type : 'found', handler : Handler, params : Object }
 *   | { type : 'wrongMethod', allow : String[] }
 *   | { type : 'notFound' }
 *   | { type : 'badPath' }
 */
const emptyNode = { statics: new Map(), param: null, wildcard: new Map(), methods: new Map() }

/**
 * Splits a path up on its slashes, ignoring a trailing one
 * @private
 * @sig toSegments : String -> String[]
 */
function toSegments (path) {
  const end = path.length > 1 && path.endsWith('/') ? path.length - 1 : path.length
  const segments = []
  let start = 1

  if (end <= start) {
    return segments
  }

  // This runs for every request this loops out performs split by about 2x
  while (start <= end) {
    const slash = path.indexOf('/', start)
    const stop = slash === -1 || slash > end ? end : slash

    segments.push(path.slice(start, stop))
    start = stop + 1
  }

  return segments
}

/**
 * Finds the params of a route and which segment each one gets its value from
 * @private
 * @sig toParams : (String, String[]) -> Param[]
 */
function toParams (path, segments) {
  const params = segments.flatMap((segment, index) => {
    if (segment === '*') {
      return [{ name: '*', index }]
    }

    return segment.startsWith(':') ? [{ name: segment.slice(1), index }] : []
  })
  const names = params.map(p => p.name)

  if (new Set(names).size !== names.length) {
    throw _mistake({
      code: 'OCTORIS_INVALID_PATH',
      problem: `The path ${path} uses the same param name more than once, so one value would replace the other.`,
      example: '/users/:userId/posts/:postId'
    })
  }

  return params
}

/**
 * Adds a route under its method, throws if that method is already taken
 * @private
 * @sig addMethod : (Methods, Leaf) -> Methods
 */
function addMethod (methods, route) {
  const existing = methods.get(route.method)

  if (existing) {
    throw _mistake({
      code: 'OCTORIS_ROUTE_CONFLICT',
      problem: `${route.method} ${route.path} and ${existing.method} ${existing.path} match the same requests, ` +
        'so I can not tell which handler to use.',
      example: `${route.method}('${existing.path}', handler)`,
      hint: 'Keep one of them, or change a path. Names of params and a slash at the end do not make a path different.'
    })
  }

  return new Map([...methods, [route.method, route]])
}

/**
 * Gives back a new tree with the route added
 * @private
 * @sig insert : (Node, String[], Leaf) -> Node
 * @param {any} node
 * @param {string[]} path
 * @param {any} route
 */
function insert (node, [segment, ...rest], route) {
  if (segment === undefined) {
    return { ...node, methods: addMethod(node.methods, route) }
  }

  if (segment === '*') {
    return { ...node, wildcard: addMethod(node.wildcard, route) }
  }

  if (segment.startsWith(':')) {
    return { ...node, param: insert(node.param || emptyNode, rest, route) }
  }

  const child = insert(node.statics.get(segment) || emptyNode, rest, route)

  return { ...node, statics: new Map([...node.statics, [segment, child]]) }
}

/**
 * Builds a route tree out of a list of routes
 * @public
 * @sig buildTree : Route[] -> Node
 * @param {RouteList} routes Routes made by the route helpers, in any order
 * @returns {Object} The root node of the tree
 */
export function buildTree (routes) {
  return _flatRoutes('router', routes).reduce((tree, { method, path, handler }) => {
    _checkPath(method, path)

    const segments = toSegments(path)

    return insert(tree, segments, { method, path, handler, params: toParams(path, segments) })
  }, emptyNode)
}

/**
 * Picks the route for a method, a HEAD request can be answered by a GET route
 * @private
 * @sig pick : (Methods, String) -> Leaf | undefined
 */
function pick (methods, method) {
  return methods.get(method) || (method === 'HEAD' ? methods.get('GET') : undefined)
}

/**
 * Walks the tree trying exact segments first, then params, then wildcards
 * @private
 * @sig find : (Node, String[], Number, String) -> Leaf | undefined
 */
function find (node, segments, index, method) {
  if (index === segments.length) {
    return pick(node.methods, method) || pick(node.wildcard, method)
  }

  const segment = segments[index]
  const child = node.statics.get(segment)

  return (child && find(child, segments, index + 1, method)) ||
    (node.param && segment !== '' && find(node.param, segments, index + 1, method)) ||
    pick(node.wildcard, method)
}

/**
 * Lists every method that could answer a path, only needed once nothing was found
 * @private
 * @sig allowedMethods : (Node, String[], Number) -> String[]
 */
function allowedMethods (node, segments, index) {
  const wildcard = [...node.wildcard.keys()]

  if (index === segments.length) {
    return [...node.methods.keys(), ...wildcard]
  }

  const segment = segments[index]
  const child = node.statics.get(segment)

  return [
    ...(child ? allowedMethods(child, segments, index + 1) : []),
    ...(node.param && segment !== '' ? allowedMethods(node.param, segments, index + 1) : []),
    ...wildcard
  ]
}

/**
 * Reads the value of each param out of the request path
 * @private
 * @sig readParams : (Param[], String[]) -> Object
 */
function readParams (params, segments) {
  const result = {}

  for (const { name, index } of params) {
    result[name] = name === '*' ? segments.slice(index).join('/') : segments[index]
  }

  return result
}

/**
 * Decodes each segment, gives back null when the encoding is broken, like /%zz
 * @private
 * @sig decode : String[] -> String[] | null
 */
function decode (segments) {
  try {
    return segments.map(decodeURIComponent)
  } catch {
    return null
  }
}

/**
 * Finds the route for a request, this never changes the tree
 * @public
 * @sig match : (Node, String, String) -> Match
 * @param {Object} tree A tree made by buildTree
 * @param {String} method The request method
 * @param {String} path The request path, without a query string
 * @returns {Object} The Match, check its type to see what was found
 */
export function match (tree, method, path) {
  const raw = toSegments(path)
  const segments = path.includes('%') ? decode(raw) : raw

  if (!segments) {
    return { type: 'badPath' }
  }

  const route = find(tree, segments, 0, method)

  if (route) {
    return { type: 'found', handler: route.handler, params: readParams(route.params, segments) }
  }

  const allowed = new Set(allowedMethods(tree, segments, 0))

  if (!allowed.size) {
    return { type: 'notFound' }
  }

  if (allowed.has('GET')) {
    allowed.add('HEAD')
  }

  return { type: 'wrongMethod', allow: [...allowed].sort() }
}
