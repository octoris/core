import { GET, POST, group, redirect, withBody, withHeaders, wrap } from 'octoris'
import { requireUser } from '../middleware.js'
import { readFields } from '../pages/forms.js'
import { notFoundPage } from '../pages/page.js'
import { checkNote, createNote, deleteNote, findNote, findSharedNote, shareNote, unshareNote, updateNote } from './notes.js'
import { editPage, notePage, sharedPage } from './pages.js'

const withForm = withBody({ limit: 200_000 })

/**
 * Reads a note from a form, which always sends line breaks as \r\n
 * @sig readNote : Request -> { title : String, text : String }
 */
function readNote ({ body }) {
  const { title, text } = readFields(['title', 'text'], body)

  return { title: title.trim(), text: text.replaceAll('\r\n', '\n') }
}

/**
 * Finds the note from the path and adds it to the request, for the routes that are about one note
 * @sig withNote : Database -> Handler -> Handler
 */
function withNote (db) {
  return handler => request => {
    const note = findNote(db, request.user, request.params.id)

    return note ? handler({ ...request, note }) : notFoundPage(request)
  }
}

/**
 * Everything to write, change, delete and share notes
 * @sig noteRoutes : Database -> Route[]
 */
export function noteRoutes (db) {
  function create (request) {
    const note = readNote(request)
    const errors = checkNote(note)

    return Object.keys(errors).length > 0
      ? editPage(400, { user: request.user, heading: 'New note', note, errors })
      : redirect(303, `/notes/${createNote(db, request.user, note).id}`)
  }

  function update (request) {
    const note = { ...request.note, ...readNote(request) }
    const errors = checkNote(note)

    return Object.keys(errors).length > 0
      ? editPage(400, { user: request.user, heading: 'Edit note', note, errors })
      : redirect(303, `/notes/${updateNote(db, request.note, note).id}`)
  }

  function remove ({ note }) {
    deleteNote(db, note)

    return redirect(303, '/')
  }

  function share ({ note }) {
    shareNote(db, note)

    return redirect(303, `/notes/${note.id}`)
  }

  function unshare ({ note }) {
    unshareNote(db, note)

    return redirect(303, `/notes/${note.id}`)
  }

  function showShared (request) {
    const note = findSharedNote(db, request.params.token)

    // The link is only for people who got it, so search engines should not show it
    return note ? withHeaders({ 'x-robots-tag': 'noindex' }, sharedPage(request.user, note)) : notFoundPage(request)
  }

  return [
    GET('/shared/:token', showShared),
    wrap(requireUser, group('/notes', [
      GET('/new', ({ user }) => editPage(200, { user, heading: 'New note' })),
      POST('/', withForm(create)),
      wrap(withNote(db), group('/:id', [
        GET('/', ({ user, note }) => notePage(user, note)),
        GET('/edit', ({ user, note }) => editPage(200, { user, heading: 'Edit note', note })),
        POST('/', withForm(update)),
        POST('/delete', remove),
        POST('/share', share),
        POST('/unshare', unshare)
      ]))
    ]))
  ]
}
