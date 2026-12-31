import { createApp } from '../app.js'
import { openDatabase } from '../database.js'

/**
 * A browser for tests, it remembers cookies between requests
 * @sig startBrowser : Handler -> (String, String, Object) -> Promise Response
 */
export function startBrowser (app) {
  const cookies = new Map()

  return async (method, path, body, headers = {}) => {
    const cookie = [...cookies].map(pair => pair.join('=')).join('; ')
    const response = await app({ method, path, body, headers: { cookie, ...headers } })

    for (const line of response.headers['set-cookie'] ?? []) {
      const [pair, ...options] = line.split('; ')
      const [name, value] = pair.split('=')

      options.includes('Max-Age=0') ? cookies.delete(name) : cookies.set(name, value)
    }

    return response
  }
}

/**
 * Starts the app with an empty database, and opens a browser
 * @sig start : () -> { db : Database, app : Handler, visit : (String, String, Object) -> Promise Response }
 */
export function start () {
  const db = openDatabase(':memory:')
  const app = createApp(db)

  return { db, app, visit: startBrowser(app) }
}
