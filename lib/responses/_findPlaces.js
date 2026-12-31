/**
 * Finds out where each value in an html template ends up.
 *
 * Types used in the signatures below:
 *
 * Place :
 *   { type : 'text' }
 *   | { type : 'tag' } -- between the attributes, or the name of a tag
 *   | { type : 'attribute', name : String | undefined, quote : String, before : Number, isFirst : Boolean }
 *   | { type : 'unquoted' } -- an attribute without quotes
 *   | { type : 'raw', name : String } -- in a script or style tag
 *
 * State : { mode : String, tag : String, name : String | undefined, quote : String, before : Number, isFirst : Boolean }
 */

const start = { mode: 'text', tag: '', name: undefined, quote: '', before: 0, isFirst: true }

/**
 * Reads on from text, until a tag or a comment starts
 * @private
 * @sig readText : (State, String) -> [State, String]
 */
function readText (state, html) {
  // A tag at the very end gets its name from the value
  const found = /<(?:!--|(\/?)([a-z][^\s/>]*)|\/?$)/i.exec(html)

  if (!found) {
    return [state, '']
  }

  const rest = html.slice(found.index + found[0].length)

  return found[0] === '<!--'
    ? [{ ...state, mode: 'comment' }, rest]
    : [{ ...state, mode: 'tag', tag: found[1] ? '' : (found[2] ?? '').toLowerCase() }, rest]
}

/**
 * Reads on from inside of a tag, until it ends or the value of an attribute starts
 * @private
 * @sig readTag : (State, String) -> [State, String]
 */
function readTag (state, html) {
  const end = html.search(/["'>]/)

  if (end === -1) {
    return [/=\s*[^\s]*$/.test(html) ? { ...state, mode: 'unquoted' } : state, '']
  }

  const rest = html.slice(end + 1)

  if (html[end] === '>') {
    return [{ ...state, mode: ['script', 'style'].includes(state.tag) ? 'raw' : 'text' }, rest]
  }

  const [, name] = /([^\s"'<>/=]+)\s*=\s*$/.exec(html.slice(0, end)) ?? []

  return [{ ...state, mode: 'attribute', name: name?.toLowerCase(), quote: html[end], before: 0, isFirst: true }, rest]
}

/**
 * Reads on from inside of the quotes of an attribute
 * @private
 * @sig readAttribute : (State, String) -> [State, String]
 */
function readAttribute (state, html) {
  const end = html.indexOf(state.quote)

  return end === -1
    ? [{ ...state, before: state.before + html.length }, '']
    : [{ ...state, mode: 'tag' }, html.slice(end + 1)]
}

/**
 * Reads on until some text is found, and changes the mode after it
 * @private
 * @sig readUntil : (State, String, RegExp, String) -> [State, String]
 */
function readUntil (state, html, pattern, mode) {
  const found = pattern.exec(html)

  return found ? [{ ...state, mode, tag: '' }, html.slice(found.index + found[0].length)] : [state, '']
}

const readers = {
  text: readText,
  tag: readTag,
  // The value ended up in here, so it is over when something else follows
  unquoted: readTag,
  attribute: readAttribute,
  comment: (state, html) => readUntil(state, html, /-->/, 'text'),
  raw: (state, html) => readUntil(state, html, new RegExp(`</${state.tag}`, 'i'), 'tag')
}

/**
 * Reads one piece of a template
 * @private
 * @sig read : (State, String) -> State
 */
function read (state, html) {
  let current = state
  let rest = html

  while (rest !== '') {
    [current, rest] = readers[current.mode](current, rest)
  }

  return current
}

/**
 * Turns the state after a piece of the template into the place of the value that follows
 * @private
 * @sig toPlace : State -> Place
 */
function toPlace ({ mode, tag, name, quote, before, isFirst }) {
  switch (mode) {
    case 'attribute':
      return { type: 'attribute', name, quote, before, isFirst }
    case 'raw':
      return { type: 'raw', name: tag }
    case 'comment':
      return { type: 'text' }
    default:
      return { type: mode }
  }
}

/**
 * Finds the place of every value in a template
 * @private
 * @sig _findPlaces : String[] -> Place[]
 */
export function _findPlaces (strings) {
  const places = []
  let state = start

  for (const html of strings.slice(0, -1)) {
    state = read(state, html)
    places.push(toPlace(state))
    state = { ...state, isFirst: false }
  }

  return places
}
