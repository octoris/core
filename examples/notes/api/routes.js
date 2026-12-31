import { DELETE, GET, POST, PUT, group, json, send, withBody, withHeaders, wrap } from 'octoris'
import { createSession, deleteSession, findByToken } from '../accounts/sessions.js'
import { findByLogin } from '../accounts/users.js'
import { withNote } from '../notes/middleware.js'
import { checkNote, createNote, deleteNote, listNotes, updateNote } from '../notes/notes.js'
import { readFields } from '../pages/forms.js'

const withJson = withBody({ limit: 200_000 })

/**
 * Describes a note for the outside, so changing the database does not change the api
 * @sig toJson : Note -> Object
 */
function toJson ({ id, title, text, updatedAt, shareToken }) {
  return { id, title, text, updatedAt: new Date(updatedAt).toISOString(), isShared: shareToken !== null }
}

function notFound () {
  return json(404, { error: 'There is no note with that id' })
}

/**
 * Finds the user by the token in the authorization header. Cookies do not work here on purpose,
 * browsers send those along by themselves
 * @sig withToken : Database -> Handler -> Handler
 */
function withToken (db) {
  return handler => request => {
    const [, token = ''] = /^Bearer (\S+)$/i.exec(request.headers?.authorization) ?? []
    const user = findByToken(db, token)

    return user
      ? handler({ ...request, user, token })
      : withHeaders({ 'www-authenticate': 'Bearer' }, json(401, { error: 'Log in first, with POST /api/session' }))
  }
}

/**
 * The same notes as on the pages, for programs
 * @sig apiRoutes : Database -> Route[]
 */
export function apiRoutes (db) {
  async function logIn ({ body }) {
    const user = await findByLogin(db, readFields(['name', 'password'], body))

    return user
      ? json(201, { token: createSession(db, user) })
      : json(401, { error: 'That name and password do not belong together' })
  }

  function logOut ({ token }) {
    deleteSession(db, token)

    return send(204, '')
  }

  function list ({ user }) {
    return json(200, listNotes(db, user).map(toJson))
  }

  function create ({ user, body }) {
    const note = readFields(['title', 'text'], body)
    const errors = checkNote(note)

    if (Object.keys(errors).length > 0) {
      return json(400, { errors })
    }

    const created = createNote(db, user, note)

    return withHeaders({ location: `/api/notes/${created.id}` }, json(201, toJson(created)))
  }

  function update ({ note, body }) {
    const changed = readFields(['title', 'text'], body)
    const errors = checkNote(changed)

    return Object.keys(errors).length > 0
      ? json(400, { errors })
      : json(200, toJson(updateNote(db, note, changed)))
  }

  function remove ({ note }) {
    deleteNote(db, note)

    return send(204, '')
  }

  return group('/api', [
    POST('/session', withJson(logIn)),
    wrap(withToken(db), [
      DELETE('/session', logOut),
      GET('/notes', list),
      POST('/notes', withJson(create)),
      wrap(withNote(db, notFound), group('/notes/:id', [
        GET('/', ({ note }) => json(200, toJson(note))),
        PUT('/', withJson(update)),
        DELETE('/', remove)
      ]))
    ])
  ])
}
