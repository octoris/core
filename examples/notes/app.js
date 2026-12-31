import path from 'node:path'
import { GET, compose, html, json, router, serveStatic, wrap } from 'octoris'
import { accountRoutes } from './accounts/routes.js'
import { apiRoutes } from './api/routes.js'
import { withSameOrigin, withSecurity, withUser } from './middleware.js'
import { listNotes } from './notes/notes.js'
import { listPage } from './notes/pages.js'
import { noteRoutes } from './notes/routes.js'
import { notFoundPage, page } from './pages/page.js'

const root = path.join(import.meta.dirname, 'public')

/**
 * Checks if a request is from a program, those want json instead of a page
 * @sig isApi : Request -> Boolean
 */
export function isApi ({ path }) {
  return path.startsWith('/api/')
}

function welcome () {
  return page(200, { title: 'Welcome' }, html`
    <p>Write down what you want to remember, and share it if you like. <a href="/signup">Sign up</a> to start.</p>`)
}

/**
 * Puts the whole app together. It gets its database from outside, so a test can give it an empty one
 * @sig createApp : Database -> Handler
 */
export function createApp (db) {
  function home ({ user }) {
    return user ? listPage(user, listNotes(db, user)) : welcome()
  }

  function notFound (request) {
    return isApi(request) ? json(404, { error: 'There is nothing here' }) : withUser(db)(notFoundPage)(request)
  }

  const app = router([
    GET('/public/*', serveStatic({ root })),
    apiRoutes(db),
    wrap(withUser(db), [
      GET('/', home),
      accountRoutes(db),
      noteRoutes(db)
    ])
  ], { notFound })

  return compose(withSecurity, withSameOrigin)(app)
}
