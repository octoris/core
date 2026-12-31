import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const hash = promisify(scrypt)
const size = 32

// Slow on purpose, so a stolen database is not much use for guessing passwords
const cost = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }

/**
 * Turns a password into something that is safe to store, it can not be turned back
 * @sig hashPassword : String -> Promise String
 */
export async function hashPassword (password) {
  const salt = randomBytes(16)
  const key = await hash(password, salt, size, cost)

  return `${salt.toString('hex')}:${key.toString('hex')}`
}

/**
 * Checks a password against a stored one
 * @sig isPassword : (String, String) -> Promise Boolean
 */
export async function isPassword (password, stored) {
  const [salt, key] = stored.split(':').map(part => Buffer.from(part, 'hex'))

  return timingSafeEqual(await hash(password, salt, size, cost), key)
}
