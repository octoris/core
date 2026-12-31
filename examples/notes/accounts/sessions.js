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
 * Logs in a user, the browser gets a random token in a cookie
 * @sig startSession : (Database, User, Response) -> Response
 */
export function startSession (db, user, response) {
  const token = randomBytes(32).toString('base64url')

  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now())
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(hashToken(token), user.id, now() + lifetime)

  return withCookie({ ...cookie, value: token, maxAge: lifetime }, response)
}

/**
 * Logs out a user. The session is really gone after this, also when someone copied the cookie
 * @sig endSession : (Database, Request, Response) -> Response
 */
export function endSession (db, request, response) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(hashToken(parseCookies(request).session ?? ''))

  return withoutCookie(cookie, response)
}

/**
 * Finds the user that is logged in
 * @sig findUser : (Database, Request) -> User | undefined
 */
export function findUser (db, request) {
  const { session } = parseCookies(request)

  return session && db
    .prepare('SELECT users.id, users.name FROM sessions JOIN users ON users.id = user_id WHERE token = ? AND expires_at > ?')
    .get(hashToken(session), now())
}
