import { json, redirect, send, withHeaders } from 'octoris'
import { findUser } from './accounts/sessions.js'

/**
 * Adds the user that is logged in to the request, or undefined
 * @sig withUser : Database -> Handler -> Handler
 */
export function withUser (db) {
  return handler => request => handler({ ...request, user: findUser(db, request) })
}

/**
 * Sends a stranger to the page to log in
 * @sig requireUser : Handler -> Handler
 */
export function requireUser (handler) {
  return request => request.user ? handler(request) : redirect(303, '/login')
}

/**
 * Tells browsers to be strict, even if someone finds a way to add their own html to a page
 * @sig withSecurity : Handler -> Handler
 */
export function withSecurity (handler) {
  return async request => withHeaders({
    'content-security-policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'referrer-policy': 'same-origin',
    'x-content-type-options': 'nosniff'
  }, await handler(request))
}

/**
 * Refuses a form that was sent from another website. Browsers say where a request comes from,
 * and a website can not change that
 * @sig withSameOrigin : Handler -> Handler
 */
export function withSameOrigin (handler) {
  return request => {
    const isReading = ['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    const from = request.headers?.['sec-fetch-site'] ?? 'none'

    return isReading || ['same-origin', 'none'].includes(from)
      ? handler(request)
      : send(403, 'This form was sent from another website')
  }
}

/**
 * Checks if a request is from a program, those want json instead of a page
 * @sig isApi : Request -> Boolean
 */
export function isApi ({ path }) {
  return path.startsWith('/api/')
}

/**
 * Octoris answers some requests by itself, like one with broken json. A program wants those as json too
 * @sig withApiErrors : Handler -> Handler
 */
export function withApiErrors (handler) {
  return async request => {
    const response = await handler(request)

    return isApi(request) && response.reason
      ? withHeaders({ ...response.headers, 'content-type': 'application/json' }, json(response.status, { error: response.reason }))
      : response
  }
}
