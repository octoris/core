import { randomBytes } from 'node:crypto'

/**
 * Everything about notes in the database
 *
 * Note : { id : Number, title : String, text : String, updatedAt : Number, shareToken : String | null }
 */

const columns = 'id, title, text, updated_at AS updatedAt, share_token AS shareToken'

/**
 * Finds what is wrong with a note, by the name of the field
 * @sig checkNote : { title : String, text : String } -> { title : String | undefined, text : String | undefined }
 */
export function checkNote ({ title, text }) {
  return {
    ...((title.trim() === '' || title.length > 100) && { title: 'Use 1 to 100 characters' }),
    ...(text.length > 20_000 && { text: 'Use no more than 20000 characters' })
  }
}

/**
 * All notes of a user, the last one they changed comes first
 * @sig listNotes : (Database, User) -> Note[]
 */
export function listNotes (db, user) {
  return db.prepare(`SELECT ${columns} FROM notes WHERE user_id = ? ORDER BY updated_at DESC, id DESC`).all(user.id)
}

/**
 * @sig findNote : (Database, User, String) -> Note | undefined
 */
export function findNote (db, user, id) {
  return db.prepare(`SELECT ${columns} FROM notes WHERE user_id = ? AND id = ?`).get(user.id, id)
}

/**
 * Finds a note someone shared, for anyone who has the link
 * @sig findSharedNote : (Database, String) -> { title : String, text : String, author : String } | undefined
 */
export function findSharedNote (db, token) {
  return db
    .prepare('SELECT title, text, users.name AS author FROM notes JOIN users ON users.id = user_id WHERE share_token = ?')
    .get(token)
}

/**
 * @sig createNote : (Database, User, { title : String, text : String }) -> Note
 */
export function createNote (db, user, { title, text }) {
  return db
    .prepare(`INSERT INTO notes (user_id, title, text, updated_at) VALUES (?, ?, ?, ?) RETURNING ${columns}`)
    .get(user.id, title, text, Date.now())
}

/**
 * @sig updateNote : (Database, Note, { title : String, text : String }) -> Note
 */
export function updateNote (db, note, { title, text }) {
  return db
    .prepare(`UPDATE notes SET title = ?, text = ?, updated_at = ? WHERE id = ? RETURNING ${columns}`)
    .get(title, text, Date.now(), note.id)
}

/**
 * @sig deleteNote : (Database, Note) -> undefined
 */
export function deleteNote (db, note) {
  db.prepare('DELETE FROM notes WHERE id = ?').run(note.id)
}

/**
 * Makes a link for a note that nobody can guess, sharing it again gives it a new one
 * @sig shareNote : (Database, Note) -> undefined
 */
export function shareNote (db, note) {
  db.prepare('UPDATE notes SET share_token = ? WHERE id = ?').run(randomBytes(16).toString('base64url'), note.id)
}

/**
 * Makes the link of a note stop working
 * @sig unshareNote : (Database, Note) -> undefined
 */
export function unshareNote (db, note) {
  db.prepare('UPDATE notes SET share_token = NULL WHERE id = ?').run(note.id)
}
