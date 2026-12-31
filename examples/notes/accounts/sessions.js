import { createHash, randomBytes } from 'node:crypto'
import { parseCookies, withCookie, withoutCookie } from 'octoris'

const cookie = { name: 'session' }
const lifetime = 60 * 60 * 24 * 30

function now () {
  return Math.floor(Date.now() / 1000)
}

/**
 * Only the hash of a token is stored, so nobody can log in with a stolen database
 * @sig hashToken : String -> String
 */
function hashToken (token) {
  return createHash('sha256').update(token).digest('hex')
}

/**
 * Makes a session for a user, and gives back the random token that belongs to it
 * @sig createSession : (Database, User) -> String
 */
export function createSession (db, user) {
  const token = randomBytes(32).toString('base64url')

  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now())
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(hashToken(token), user.id, now() + lifetime)

  return token
}

/**
 * Removes a session. It is really gone after this, also for someone who copied the token
 * @sig deleteSession : (Database, String) -> undefined
 */
export function deleteSession (db, token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(hashToken(token))
}

/**
 * Finds the user a token belongs to
 * @sig findByToken : (Database, String) -> User | undefined
 */
export function findByToken (db, token) {
  return db
    .prepare('SELECT users.id, users.name FROM sessions JOIN users ON users.id = user_id WHERE token = ? AND expires_at > ?')
    .get(hashToken(token), now())
}

/**
 * Logs in a user in the browser, the token goes into a cookie
 * @sig startSession : (Database, User, Response) -> Response
 */
export function startSession (db, user, response) {
  return withCookie({ ...cookie, value: createSession(db, user), maxAge: lifetime }, response)
}

/**
 * Logs out a user in the browser
 * @sig endSession : (Database, Request, Response) -> Response
 */
export function endSession (db, request, response) {
  deleteSession(db, parseCookies(request).session ?? '')

  return withoutCookie(cookie, response)
}

/**
 * Finds the user that is logged in in the browser
 * @sig findUser : (Database, Request) -> User | undefined
 */
export function findUser (db, request) {
  return findByToken(db, parseCookies(request).session ?? '')
}
