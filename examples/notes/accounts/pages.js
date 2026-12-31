import { html } from 'octoris'
import { field } from '../pages/forms.js'
import { page } from '../pages/page.js'

/**
 * The page to make an account, with what went wrong the last time
 * @sig signUpPage : (Number, { name : String, errors : Object }) -> Response
 */
export function signUpPage (status, { name, errors = {} } = {}) {
  return page(status, { title: 'Sign up' }, html`
    <form method="post">
      ${field({ name: 'name', label: 'Name', value: name, error: errors.name, autocomplete: 'username' })}
      ${field({ name: 'password', label: 'Password', type: 'password', error: errors.password, autocomplete: 'new-password' })}
      <button>Sign up</button>
    </form>
    <p>Do you have an account? <a href="/login">Log in</a></p>`)
}

/**
 * The page to log in, with what went wrong the last time
 * @sig logInPage : (Number, { name : String, error : String }) -> Response
 */
export function logInPage (status, { name, error } = {}) {
  return page(status, { title: 'Log in' }, html`
    ${error && html`<p class="error" role="alert">${error}</p>`}
    <form method="post">
      ${field({ name: 'name', label: 'Name', value: name, autocomplete: 'username' })}
      ${field({ name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' })}
      <button>Log in</button>
    </form>
    <p>New here? <a href="/signup">Sign up</a></p>`)
}
