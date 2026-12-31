import { hashPassword, isPassword } from './passwords.js'

// Nobody has this password, it is only here to spend time on
const nobody = { password: await hashPassword('nobody') }

/**
 * Adds a user, gives back undefined when the name is already taken
 * @sig createUser : (Database, { name : String, password : String }) -> Promise (User | undefined)
 */
export async function createUser (db, { name, password }) {
  return db
    .prepare('INSERT INTO users (name, password) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING id, name')
    .get(name, await hashPassword(password))
}

/**
 * Finds the user with this name and password. It takes just as long when there is no such user,
 * or the time would tell a stranger which names exist
 * @sig findByLogin : (Database, { name : String, password : String }) -> Promise (User | undefined)
 */
export async function findByLogin (db, { name, password }) {
  const found = db.prepare('SELECT id, name, password FROM users WHERE name = ?').get(name)
  const isRight = await isPassword(password, (found ?? nobody).password)

  return found && isRight ? { id: found.id, name: found.name } : undefined
}

/**
 * Finds what is wrong with a new account, by the name of the field
 * @sig checkAccount : { name : String, password : String } -> { name : String | undefined, password : String | undefined }
 */
export function checkAccount ({ name, password }) {
  return {
    ...(!/^[\w-]{3,20}$/.test(name) && { name: 'Use 3 to 20 letters, numbers, - or _' }),
    ...((password.length < 8 || password.length > 200) && { password: 'Use at least 8 characters, and no more than 200' })
  }
}
