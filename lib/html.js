/* eslint no-template-curly-in-string: "off" -- the examples in the errors show templates */
import { _describe } from './_internals/_describe.js'
import { _findPlaces } from './_internals/_findPlaces.js'
import { _isHtml, _toHtml } from './_internals/_toHtml.js'
import { _mistake } from './_internals/_mistake.js'

/**
 * @import { Html, HtmlValue } from './types.js'
 */

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }

// These run or load whatever is in them, the name of an attribute can also come from a value
const urls = [undefined, 'href', 'src', 'action', 'formaction', 'xlink:href', 'data', 'poster', 'ping']

// The pieces of a template are the same list every time it is used, so this only has to be done once
const known = new WeakMap()

/**
 * Replaces the characters that mean something in html
 * @private
 * @sig escape : String -> String
 */
function escape (text) {
  return text.replace(/[&<>"']/g, char => entities[char])
}

/**
 * Turns a value into text, nothing is shown for true, false, null and undefined
 * @private
 * @sig toText : a -> String
 */
function toText (value) {
  if (value === undefined || value === null || typeof value === 'boolean') {
    return ''
  }

  // An object without a prototype, like params, does not have a toString
  const text = ['function', 'symbol'].includes(typeof value) || !value.toString ? null : String(value)

  // Only things that know how to show themselves are useful here, like a date or a url
  if (text === null || text.startsWith('[object ')) {
    const isPromise = typeof value.then === 'function'

    throw _mistake({
      code: 'OCTORIS_INVALID_HTML',
      problem: `I can not show ${_describe(value)} in html.`,
      example: isPromise ? 'const user = await findUser(id)\n\nhtml`<h1>${user.name}</h1>`' : 'html`<h1>${user.name}</h1>`',
      hint: isPromise
        ? 'Is there an await missing? The value has to be there before it can be shown.'
        : 'Use text, a number, a list, or another piece of html.'
    })
  }

  return text
}

/**
 * Throws for places where a value can never be safe
 * @private
 * @sig checkPlace : Place -> Place
 */
function checkPlace (place) {
  if (place.type === 'unquoted') {
    throw _mistake({
      code: 'OCTORIS_UNSAFE_HTML',
      problem: 'There is a value in an attribute without quotes, so a space in it would start a new attribute.',
      example: 'html`<a href="${url}">Read more</a>`',
      hint: 'Put quotes around the whole value of the attribute.'
    })
  }

  if (place.type === 'raw') {
    throw _mistake({
      code: 'OCTORIS_UNSAFE_HTML',
      problem: `There is a value inside of a <${place.name}> tag, and I can not make that safe.`,
      example: 'html`<div id="app" data-user="${JSON.stringify(user)}"></div>`',
      hint: 'Put it in a data attribute like this. A script can read it with JSON.parse(element.dataset.user)'
    })
  }

  if (place.type === 'attribute' && /^(?:on|srcdoc$)/.test(place.name ?? '')) {
    throw _mistake({
      code: 'OCTORIS_UNSAFE_HTML',
      problem: `There is a value in the ${place.name} attribute, which runs what is in there. I can not make that safe.`,
      example: 'html`<button data-id="${id}">Remove</button>`',
      hint: 'Put it in a data attribute like this, and use it from a script file.'
    })
  }

  return place
}

/**
 * Finds the places of a template, and remembers them
 * @private
 * @sig findPlaces : String[] -> Place[]
 */
function findPlaces (strings) {
  const places = known.get(strings) ?? _findPlaces(strings).map(checkPlace)

  known.set(strings, places)

  return places
}

/**
 * Makes a value safe for the place it goes to
 * @private
 * @sig render : (Place, a) -> String
 */
function render (place, value) {
  if (Array.isArray(value)) {
    return value.map(item => render(place, item)).join('')
  }

  if (_isHtml(value)) {
    // It is already escaped, but a quote would still end the attribute
    return place.type === 'attribute' ? value.html.replace(/["']/g, char => entities[char]) : value.html
  }

  const text = toText(value)

  if (place.type === 'tag' && !/^(?!on|(?:srcdoc|script|style)$)[a-z\d][\w:-]*$|^$/i.test(text)) {
    throw _mistake({
      code: 'OCTORIS_UNSAFE_HTML',
      problem: 'There is a value between the attributes of a tag, and only the name of an attribute is safe there.',
      example: 'html`<input ${isDone && \'checked\'} class="${name}">`',
      hint: 'Write the attribute in the template, with quotes around the value. For one that is not always there, use another html`...` inside of this one.'
    })
  }

  return escape(text)
}

/**
 * Checks if a url runs a script when it is opened, browsers ignore spaces and line breaks in there
 * @private
 * @sig isScript : String -> Boolean
 */
function isScript (url) {
  return /^javascript:/i.test(url.replace(/[\s\p{Cc}]+/gu, ''))
}

/**
 * Replaces the url at the end of some html when it would run a script. This does not throw, or
 * one user with a bad link could take down a page for everyone.
 * @private
 * @sig checkUrl : (String, Number, String) -> String
 */
function checkUrl (output, from, quote) {
  const end = output.indexOf(quote, from)

  return end !== -1 && isScript(output.slice(from, end)) ? `${output.slice(0, from)}#${output.slice(end)}` : output
}

/**
 * Makes a piece of html, every value in it is escaped so a user can not add their own html or scripts.
 * Lists are put together, and nothing is shown for true, false, null and undefined
 * @public
 * @category Responses
 * @sig html : (String[], ...a) -> Html
 * @param {TemplateStringsArray} strings The template
 * @param {...HtmlValue} values The values in the template, another piece of html is used as it is
 * @returns {Html} The html, to use in send or in another piece of html
 * @example
 * const name = '<script>'
 *
 * send(200, html`<h1>Hello ${name}!</h1>`)
 * // <h1>Hello &lt;script&gt;!</h1>
 *
 * // Pieces can be used in each other
 * const items = users.map(user => html`<li>${user.name}</li>`)
 *
 * html`<ul>${items}</ul>`
 */
export function html (strings, ...values) {
  if (!Array.isArray(strings) || !Array.isArray(strings.raw)) {
    throw _mistake({
      code: 'OCTORIS_INVALID_HTML',
      problem: `I need a template for html, but I got ${_describe(strings)}.`,
      example: 'html`<h1>Hello ${name}!</h1>`',
      hint: 'Put the template right after html, without ( and ).'
    })
  }

  const places = findPlaces(strings)
  let output = strings[0]
  let from = 0

  values.forEach((value, index) => {
    const place = places[index]
    const isUrl = place.type === 'attribute' && urls.includes(place.name)

    // Where the url starts, there can be more than one value in it
    if (isUrl && place.isFirst) {
      from = output.length - place.before
    }

    output += render(place, value) + strings[index + 1]

    if (isUrl) {
      output = checkUrl(output, from, place.quote)
    }
  })

  return _toHtml(output)
}

/**
 * Uses text as html without escaping it, like the result of a markdown library.
 * Never use this for something from a user, they could run scripts on your page
 * @public
 * @category Responses
 * @sig unsafeHtml : String -> Html
 * @param {String} text The text to use as html
 * @returns {Html} The html, to use in send or in another piece of html
 * @example
 * html`<article>${unsafeHtml(renderMarkdown(post))}</article>`
 */
export function unsafeHtml (text) {
  if (typeof text !== 'string') {
    throw _mistake({
      code: 'OCTORIS_INVALID_HTML',
      problem: `I need a string for unsafeHtml, but I got ${_describe(text)}.`,
      example: 'unsafeHtml(\'<b>Hello!</b>\')'
    })
  }

  return _toHtml(text)
}
