import { html } from 'octoris'

/**
 * Reads the fields of a form as text. A user can send anything, like the same field twice or none at all
 * @sig readFields : (String[], a) -> Object
 */
export function readFields (names, body) {
  return Object.fromEntries(names.map(name => [name, typeof body?.[name] === 'string' ? body[name] : '']))
}

/**
 * An input with its label. When there is an error, screen readers read it together with the input
 * @sig field : { name : String, label : String, type : String, value : String, error : String, autocomplete : String } -> Html
 */
export function field ({ name, label, type = 'text', value = '', error, autocomplete }) {
  return html`
    <label for="${name}">${label}</label>
    <input id="${name}" name="${name}" type="${type}" value="${value}" autocomplete="${autocomplete}" required
      ${error && html`aria-invalid="true" aria-describedby="${name}-error"`}>
    ${error && html`<p class="error" id="${name}-error">${error}</p>`}`
}

/**
 * The same as a field, for text that can have more than one line
 * @sig textField : { name : String, label : String, value : String, error : String } -> Html
 */
export function textField ({ name, label, value = '', error }) {
  // Browsers skip the first line break in here, so this one keeps the ones in the text
  return html`
    <label for="${name}">${label}</label>
    <textarea id="${name}" name="${name}" rows="12"
      ${error && html`aria-invalid="true" aria-describedby="${name}-error"`}>
${value}</textarea>
    ${error && html`<p class="error" id="${name}-error">${error}</p>`}`
}
