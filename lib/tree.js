/**
 * The route tree. Every node covers one segment of a path (the text between slashes):
 *
 * - statics: Map of exact segment names to child nodes
 * - param: the child node for a `:name` segment
 * - wildcard: Map of methods to routes for a trailing `*`
 * - methods: Map of methods to routes that end at this node
 *
 * Nodes are never changed once built, adding a route gives back a new tree.
 */
const emptyNode = { statics: new Map(), param: null, wildcard: new Map(), methods: new Map() }

const toSegments = path => {
  const end = path.length > 1 && path.endsWith('/') ? -1 : undefined
  const trimmed = path.slice(1, end)

  return trimmed === '' ? [] : trimmed.split('/')
}

/**
 * Finds the params of a route and which segment each one gets its value from
 * @private
 */
const toParams = (path, segments) => {
  const params = segments.flatMap((segment, index) => {
    if (segment === '*') {
      return [{ name: '*', index }]
    }

    return segment.startsWith(':') ? [{ name: segment.slice(1), index }] : []
  })
  const names = params.map(p => p.name)

  if (names.includes('')) {
    throw new Error(`${path} has a param without a name`)
  }

  if (new Set(names).size !== names.length) {
    throw new Error(`${path} uses the same param name more than once`)
  }

  return params
}

const addMethod = (methods, route) => {
  const existing = methods.get(route.method)

  if (existing) {
    throw new Error(`${route.method} ${route.path} conflicts with ${existing.method} ${existing.path}`)
  }

  return new Map([...methods, [route.method, route]])
}

const insert = (node, [segment, ...rest], route) => {
  if (segment === undefined) {
    return { ...node, methods: addMethod(node.methods, route) }
  }

  if (segment === '*') {
    if (rest.length) {
      throw new Error(`${route.path} can only use * at the end`)
    }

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
 * @param {Array} routes Routes made by the route helpers, in any order
 * @returns {Object} The root node of the tree
 */
export const buildTree = routes => routes.reduce((tree, { method, path, handler }) => {
  const segments = toSegments(path)

  return insert(tree, segments, { method, path, handler, params: toParams(path, segments) })
}, emptyNode)

// A HEAD request can be answered by a GET route
const pick = (methods, method) =>
  methods.get(method) || (method === 'HEAD' ? methods.get('GET') : undefined)

/**
 * Walks the tree trying exact segments first, then params, then wildcards
 * @private
 */
const find = (node, segments, index, method) => {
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
 */
const allowedMethods = (node, segments, index) => {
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

const readParams = (params, segments) => {
  const result = {}

  for (const { name, index } of params) {
    result[name] = name === '*' ? segments.slice(index).join('/') : segments[index]
  }

  return result
}

// Gives back null when the path has broken encoding, like /%zz
const decode = segments => {
  try {
    return segments.map(decodeURIComponent)
  } catch {
    return null
  }
}

/**
 * Finds the route for a request, this never changes the tree
 * @public
 * @param {Object} tree A tree made by buildTree
 * @param {String} method The request method
 * @param {String} path The request path, without a query string
 * @returns {Object} One of:
 *   { type: 'found', handler, params }
 *   { type: 'wrongMethod', allow }
 *   { type: 'notFound' }
 *   { type: 'badPath' }
 */
export const match = (tree, method, path) => {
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
