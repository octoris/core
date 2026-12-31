import path from 'node:path'
import { GET, compose, html, router, serveStatic, wrap } from 'octoris'
import { accountRoutes } from './accounts/routes.js'
import { withSameOrigin, withSecurity, withUser } from './middleware.js'
import { listNotes } from './notes/notes.js'
import { listPage } from './notes/pages.js'
import { noteRoutes } from './notes/routes.js'
import { notFoundPage, page } from './pages/page.js'

const root = path.join(import.meta.dirname, 'public')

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

  const app = router([
    GET('/public/*', serveStatic({ root })),
    wrap(withUser(db), [
      GET('/', home),
      accountRoutes(db),
      noteRoutes(db)
    ])
  ], { notFound: withUser(db)(notFoundPage) })

  return compose(withSecurity, withSameOrigin)(app)
}
