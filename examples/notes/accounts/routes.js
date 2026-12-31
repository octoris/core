import { GET, POST, redirect, withBody } from 'octoris'
import { readFields } from '../pages/forms.js'
import { logInPage, signUpPage } from './pages.js'
import { endSession, startSession } from './sessions.js'
import { checkAccount, createUser, findByLogin } from './users.js'

const withForm = withBody({ limit: 10_000 })

/**
 * Sends someone who is already logged in to the home page
 * @sig onlyGuests : Handler -> Handler
 */
function onlyGuests (handler) {
  return request => request.user ? redirect(303, '/') : handler(request)
}

/**
 * Everything to make an account, log in and log out
 * @sig accountRoutes : Database -> Route[]
 */
export function accountRoutes (db) {
  async function signUp ({ body }) {
    const account = readFields(['name', 'password'], body)
    const errors = checkAccount(account)

    if (Object.keys(errors).length > 0) {
      return signUpPage(400, { name: account.name, errors })
    }

    const user = await createUser(db, account)

    return user
      ? startSession(db, user, redirect(303, '/'))
      : signUpPage(409, { name: account.name, errors: { name: 'Someone already has this name' } })
  }

  async function logIn ({ body }) {
    const account = readFields(['name', 'password'], body)
    const user = await findByLogin(db, account)

    return user
      ? startSession(db, user, redirect(303, '/'))
      : logInPage(401, { name: account.name, error: 'That name and password do not belong together' })
  }

  function logOut (request) {
    return endSession(db, request, redirect(303, '/'))
  }

  return [
    GET('/signup', onlyGuests(() => signUpPage(200))),
    POST('/signup', withForm(signUp)),
    GET('/login', onlyGuests(() => logInPage(200))),
    POST('/login', withForm(logIn)),
    POST('/logout', logOut)
  ]
}
