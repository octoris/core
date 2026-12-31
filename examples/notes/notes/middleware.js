import { findNote } from './notes.js'

/**
 * Finds the note from the path and adds it to the request, for the routes that are about one note.
 * Pages and the api each have their own answer for when there is no such note
 * @sig withNote : (Database, Handler) -> Handler -> Handler
 */
export function withNote (db, notFound) {
  return handler => request => {
    const note = findNote(db, request.user, request.params.id)

    return note ? handler({ ...request, note }) : notFound(request)
  }
}
