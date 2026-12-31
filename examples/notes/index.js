import path from 'node:path'
import { html, listen } from 'octoris'
import { createApp } from './app.js'
import { openDatabase } from './database.js'
import { page } from './pages/page.js'

const db = openDatabase(process.env.DATABASE ?? path.join(import.meta.dirname, 'notes.db'))

function onError (error, request) {
  console.error(request.method, request.path, error)

  return page(500, { title: 'That did not work' }, html`<p>Something went wrong on our side, please try again later.</p>`)
}

const { url, close } = await listen({ port: process.env.PORT ?? 3000, onError }, createApp(db))

console.log(`Notes is running on ${url}`)

process.once('SIGTERM', async () => {
  await close()
  db.close()
})
