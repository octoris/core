import path from 'node:path'
import { GET, compose, html, router, serveStatic, wrap } from 'octoris'
import { accountRoutes } from './accounts/routes.js'
import { withSameOrigin, withSecurity, withUser } from './middleware.js'
import { page } from './pages/page.js'

const root = path.join(import.meta.dirname, 'public')

function home ({ user }) {
  return page(200, { title: 'Welcome', user }, user
    ? html`<p>You are logged in. There is nothing to write in yet, that comes next!</p>`
    : html`<p>Write down what you want to remember, and share it if you like. <a href="/signup">Sign up</a> to start.</p>`)
}

function notFound ({ user }) {
  return page(404, { title: 'Nothing here', user }, html`<p>This page does not exist. <a href="/">Go back home</a></p>`)
}

/**
 * Puts the whole app together. It gets its database from outside, so a test can give it an empty one
 * @sig createApp : Database -> Handler
 */
export function createApp (db) {
  const app = router([
    GET('/public/*', serveStatic({ root })),
    wrap(withUser(db), [
      GET('/', home),
      accountRoutes(db)
    ])
  ], { notFound: withUser(db)(notFound) })

  return compose(withSecurity, withSameOrigin)(app)
}
