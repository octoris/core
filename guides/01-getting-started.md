# Getting started

In this guide you build a small api for notes. It takes about ten minutes, and you end up with routes, middleware and a test.

You need Node.js 24 or newer.

## Set up a project

```sh
mkdir notes
cd notes
npm init -y
npm pkg set type=module
npm install octoris
```

`type=module` lets you use `import` in your files.

## Say hello

An Octoris app is a list of routes. Each route has a path and a **handler**, which is a function that takes a request and returns a response.

Create `app.js`:

```js
import { GET, router, send } from 'octoris'

function home () {
  return send(200, 'Hello from Octoris!')
}

export const app = router([
  GET('/', home)
])
```

This file doesn't start anything yet, it only describes your app.

We put the startup code in another file, this isn't required, but it makes testing your application far easier.

Create `server.js`:

```js
import { listen } from 'octoris'
import { app } from './app.js'

const { url } = await listen({ port: 3000 }, app)

console.log(`Server listening on ${url}`)
```

Now start it:

```sh
node --watch server.js
```

Open [http://localhost:3000](http://localhost:3000) and you should see your message

With `--watch`, the server restarts every time you save a file. Press `Ctrl+C` when you want to stop it.

## Read some notes

Time for something more useful. Replace everything in `app.js` with this:

```js
import { GET, group, json, router, send } from 'octoris'

const notes = new Map([
  ['1', { id: '1', text: 'Buy milk' }]
])

function home () {
  return send(200, 'Hello from Octoris!')
}

function listNotes () {
  return json(200, [...notes.values()])
}

function getNote ({ params }) {
  const note = notes.get(params.id)

  return note ? json(200, note) : json(404, { error: 'There is no note with that id' })
}

export const app = router([
  GET('/', home),
  group('/notes', [
    GET('/', listNotes),
    GET('/:id', getNote)
  ])
])
```

- `group` puts `/notes` in front of every route inside of it.
- `:id` matches anything in that spot, and you find the value in `params.id`. It is always a string.
- `json` turns your data into JSON for you.

Try hitting:
- [/notes](http://localhost:3000/notes) for our list
- [/notes/1](http://localhost:3000/notes/1) for our note
- [/notes/2](http://localhost:3000/notes/2) which gives a 404

The notes only live in memory, so they start over when the server restarts. A real app would use a database here.

## Add a note

To read what a user sends, wrap your handler in `withBody`. First, add `POST` and `withBody` to the import:

```js
import { GET, POST, group, json, router, send, withBody } from 'octoris'
```

Then add this handler below `getNote`:

```js
function createNote ({ body }) {
  if (typeof body?.text !== 'string') {
    return json(400, { error: 'A note needs some text' })
  }

  const note = { id: String(notes.size + 1), text: body.text }

  notes.set(note.id, note)

  return json(201, note)
}
```

And give it a route inside of the group:

```js
group('/notes', [
  GET('/', listNotes),
  GET('/:id', getNote),
  POST('/', withBody({}, createNote))
])
```

Send it a note from a second terminal:

```sh
curl http://localhost:3000/notes --json '{"text":"Walk the dog"}'
```

You get your new note back:

```json
{"id":"2","text":"Walk the dog"}
```

`withBody` also takes care of the bad cases. Broken JSON gets a 400 and a body that is too large gets a 413, both without running your handler. What's inside of the body is still up to you to check, like `createNote` does with `text`.

## Log every request

`withBody` is **middleware**: a function that takes a handler and returns a new one, and of course you can write your own middleware!

Change `server.js` to this:

```js
import { listen } from 'octoris'
import { app } from './app.js'

function withLogging (handler) {
  return async request => {
    const response = await handler(request)

    console.log(request.method, request.path, response.status)

    return response
  }
}

const { url } = await listen({ port: 3000 }, withLogging(app))

console.log(`Server listening on ${url}`)
```

Your whole app is a handler too, so one `withLogging` covers every route. Refresh a page, and your terminal shows something like `GET /notes 200`.

## Test it

Requests and responses are plain data, so a test doesn't need a server. Call your app with a request, and look at what comes back.

Create `app.spec.js`:

```js
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { json } from 'octoris'
import { app } from './app.js'

test('gets a note', async () => {
  const response = await app({ method: 'GET', path: '/notes/1' })

  assert.deepEqual(response, json(200, { id: '1', text: 'Buy milk' }))
})

test('does not create a note without text', async () => {
  const response = await app({ method: 'POST', path: '/notes', body: {} })

  assert.equal(response.status, 400)
})
```

Run it with the test runner that comes with Node.js:

```sh
node --test
```

## Where to go from here

That's most of Octoris: routes, handlers, and functions that wrap them.

You can find every function with an example right here in these docs.

To see how a bigger app fits together, have a look at the [notes example](https://github.com/octoris/core/tree/main/examples/notes). It has accounts, forms, a database and a JSON API.

If something goes wrong along the way, read the error in your terminal, Octoris tries to tell you what happened and how to fix it.
