# Requests and responses

A handler takes a request and returns a response. Both are plain objects:

```js
function greet ({ query }) {
  return json(200, { hello: query.name ?? 'stranger' })
}

// GET /greet?name=jim
// { hello: 'jim' }
```

Handlers can be async too, so you can `await` whatever you need before you return:

```js
async function getUser ({ params }) {
  const user = await findUser(params.id)

  return user ? json(200, user) : json(404, { error: 'There is no user with that id' })
}
```

## The request

| Name | What it is |
|---|---|
| `method` | The method, like `GET` |
| `path` | The path without the query, like `/users/1` |
| `params` | The [params](02-routes.md#params) from your route |
| `query` | Everything after the `?` |
| `headers` | The headers, with their names in lower case |
| `raw` | The request from Node.js, for anything else you need |

Middleware can add to this, like `withBody` does with `body`.

### Query

Values in the query are always strings. When a name is used more than once you get a list:

```js
// ?page=2&tag=a&tag=b
{ page: '2', tag: ['a', 'b'] }
```

A user decides what's in there, so `query.tag` can be a string, a list or `undefined`. If you always want a list, this does the trick:

```js
const tags = [query.tag ?? []].flat()
```

## Request bodies

Wrap your handler in `withBody` to read what a user sends:

```js
function createUser ({ body }) {
  if (typeof body?.name !== 'string') {
    return json(400, { error: 'A user needs a name' })
  }

  return json(201, { name: body.name })
}

const app = router([
  POST('/users', withBody({}, createUser))
])
```

It picks how to read the body by its content type:

| Content type | What you get in `body` |
|---|---|
| JSON | The parsed value |
| A url encoded form | An object, the values work the same as in the query |
| Plain text | A string |
| Nothing was sent | `undefined` |

`withBody` makes sure a body can be read, but it doesn't know what your app needs. JSON can be any value, even `null`, so always check it.

When a body can't be read, your handler doesn't run and the user gets one of these:

| Status | When |
|---|---|
| 400 | The body is broken, like JSON with a missing bracket |
| 413 | The body is larger than the limit |
| 415 | The content type is not supported, or the body is compressed |

### Text from a form

A user can leave out a field, send it twice, or send no body at all. `pickText` makes sure you always get strings:

```js
function createNote ({ body }) {
  const { title, text } = pickText(['title', 'text'], body)

  if (title.trim() === '') {
    return json(400, { error: 'A note needs a title' })
  }

  return json(201, { title, text })
}
```

A field that isn't there, or isn't text, is an empty string. Any other fields a user sends are left out. It works the same for the `query`.

### Changing the limit

A body can be 1 MB by default. The `limit` is in bytes:

```js
POST('/users', withBody({ limit: 10_000 }, createUser))
```

You can also leave out the handler, and reuse what you get back:

```js
const withSmallBody = withBody({ limit: 10_000 })

const app = router([
  POST('/users', withSmallBody(createUser)),
  POST('/posts', withSmallBody(createPost))
])
```

Or wrap your whole app, so every route has a `body`:

```js
listen({ port: 3000 }, withBody({}, app))
```

A body can only be read once, so when you wrap both your app and a route, the limit of the app is used.

### Webhooks

Services like Stripe and GitHub sign the requests they send you, so you know that it's really them. You need the exact bytes to check that, because parsing and turning it back into JSON can change them. `keepBytes` adds those as `bytes`:

```js
import { createHmac, timingSafeEqual } from 'node:crypto'

function isSigned (bytes, signature = '') {
  const expected = createHmac('sha256', process.env.WEBHOOK_SECRET).update(bytes).digest()
  const given = Buffer.from(signature, 'hex')

  return given.length === expected.length && timingSafeEqual(given, expected)
}

function handleWebhook ({ headers, body, bytes }) {
  if (!isSigned(bytes, headers['x-signature'])) {
    return json(401, { error: 'The signature is not right' })
  }

  console.log('Something happened:', body.type)

  return send(204, '')
}

POST('/webhooks', withBody({ keepBytes: true }, handleWebhook))
```

Every service does this a little differently, so look at their documentation for the name of the header and what is in it. If they have a package that checks the signature, give it the `bytes`.

> [!IMPORTANT]
> When you also wrap your whole app in `withBody`, that one reads the body first. Use `keepBytes` there, or only use `withBody` on your routes. Octoris tells you when the bytes are gone

### File uploads

A form with files needs `enctype="multipart/form-data"`, otherwise the browser only sends their names:

```html
<form action="/photos" method="post" enctype="multipart/form-data">
  <input name="title">
  <input name="photo" type="file">
  <button>Upload</button>
</form>
```

Read it with `withUpload`. The fields are in `body`, and the files are in `files`:

```js
import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { POST, json, withUpload } from 'octoris'

async function savePhoto ({ body, files }) {
  const [photo] = files.photo ?? []

  if (!photo) {
    return json(400, { error: 'Pick a photo first' })
  }

  const id = randomUUID()

  await writeFile(`uploads/${id}`, photo.stream())

  return json(201, { id, title: body.title })
}

POST('/photos', withUpload({ limit: 5_000_000 }, savePhoto))
```

There is a list of files for every name, because a user can pick more than one. A name without any files isn't there at all, that's what the `?? []` is for.

Each one is a normal [`File`](https://developer.mozilla.org/en-US/docs/Web/API/File), with a `name`, `type` and `size`. Read it with `await photo.bytes()`, `await photo.text()` or `photo.stream()`.

The `limit` is for the whole form with all of its files together, and is 10 MB by default. Users get the same 400, 413 and 415 as with `withBody`, and anything that isn't `multipart/form-data` is a 415.

> [!WARNING]
> The `name` and `type` of a file are whatever the user says they are. Don't use the name as a path, because `../../app.js` is a name too. And a `type` of `image/png` doesn't mean that it's really an image

The whole form is kept in memory while your handler runs, so keep the limit as low as you can, and [check who the user is](04-middleware.md#using-more-than-one) before you read it. For really large files, [stream them](#large-files) instead.

Do you want to show the files to other users? Then read [how to serve uploads](06-static-files.md#what-it-doesnt-do) safely.

### Large files

Without `withBody` or `withUpload`, nothing reads the request before you do. `raw` is a stream, so you can save a file of any size without keeping it in memory:

```js
import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { PUT, json } from 'octoris'

const maxSize = 5_000_000_000

async function saveVideo ({ headers, raw }) {
  // Also refuses requests that don't say how large they are
  if (!(Number(headers['content-length']) <= maxSize)) {
    return json(413, { error: 'A video can be 5 GB at most' })
  }

  const id = randomUUID()
  const path = `uploads/${id}`

  try {
    await pipeline(raw, createWriteStream(path))
  } catch (error) {
    // The user left halfway, don't keep half a video
    await rm(path, { force: true })

    throw error
  }

  return json(201, { id })
}

PUT('/videos', saveVideo)
```

The file is the whole body here, not part of a form, so send it with a script:

```js
await fetch('/videos', { method: 'PUT', body: input.files[0] })
```

> [!IMPORTANT]
> - Node.js stops requests that take longer than 5 minutes. Change `server.requestTimeout` to allow more, the `server` comes from `listen`
> - Don't wrap your whole app in `withBody` when you do this, it answers these requests with a 415. Use it on the routes that need it

## Responses

There are three functions to make a response:

```js
json(200, { id: 1 })
send(200, '<h1>Hello!</h1>')
redirect(302, '/login')
```

Each one gives you a plain object, nothing is sent until your handler returns it:

```js
{ status: 200, headers: { 'content-type': 'application/json' }, body: '{"id":1}' }
```

### Sending text

`send` treats a string as HTML, which is great for pages.

> [!WARNING]
> Never put something from a user straight into `send`, or they can run scripts on your page

```js
// Don't do this, the name can be a <script>
send(200, `<h1>Hello ${query.name}!</h1>`)
```

Use `html` for that. It escapes every value, so any damaging html ends up as just text:

```js
import { html, send } from 'octoris'

send(200, html`<h1>Hello ${query.name}!</h1>`)
```

You can use pieces of `html` in each other, and lists work too:

```js
function userPage ({ name, isAdmin, posts }) {
  return html`
    <h1>${name}</h1>
    ${isAdmin && html`<a href="/admin">Admin</a>`}
    <ul>
      ${posts.map(post => html`<li>${post.title}</li>`)}
    </ul>
  `
}

send(200, userPage(user))
```

- Nothing is shown for `true`, `false`, `null` and `undefined`, so `&&` works the way you'd expect
- Always put quotes around attributes, like `href="${url}"`. Octoris lets you know when you forget
- A link that would run a script, like `javascript:alert(1)`, is replaced with `#`
- Values can't go inside of a `<script>` or `<style>` tag, because escaping doesn't make them safe there

If you already have HTML that you trust, like the result of a Markdown library, use `unsafeHtml`:

```js
html`<article>${unsafeHtml(renderMarkdown(post))}</article>`
```

> [!CAUTION]
> `unsafeHtml` doesn't escape anything. Many Markdown libraries leave HTML from users in there, so clean that up first

Do you already like a template engine, such as Handlebars, EJS or Eta? Those work too, without any setup. They give you a string, and `send` takes a string.

When you don't need a page, use `json`, or send it as plain text:

```js
withHeaders({ 'content-type': 'text/plain; charset=utf-8' }, send(200, `Hello ${query.name}!`))
```

### Sending nothing

Use an empty string:

```js
send(204, '')
```

### Redirects

The status can be 301, 302, 303, 307 or 308. A 303 is what you want after a form, so the browser loads the next page with a `GET`:

```js
redirect(303, '/thanks')
```

> [!WARNING]
> Be careful when the url comes from a user, because it could send people to a different website

### Headers

`withHeaders` adds headers to a response, and replaces any that are already there:

```js
withHeaders({ 'cache-control': 'no-store' }, json(200, { id: 1 }))
```

Use a list to send the same header more than once, like for preloading files:

```js
withHeaders({
  link: ['</main.css>; rel=preload; as=style', '</app.js>; rel=preload; as=script']
}, send(200, page))
```

### Cookies

`parseCookies` reads the cookies from a request, and `withCookie` adds one to a response:

```js
import { json, parseCookies, redirect, withCookie } from 'octoris'

function getTheme (request) {
  const { theme = 'light' } = parseCookies(request)

  return json(200, { theme })
}

function saveTheme ({ body }) {
  const cookie = { name: 'theme', value: String(body.theme), maxAge: 31_536_000 }

  return withCookie(cookie, redirect(303, '/'))
}
```

The value is encoded for you. Use `withCookie` more than once to set more than one.

These are the options, next to `name` and `value`:

| Option | Default | What it does |
|---|---|---|
| `maxAge` | | How many seconds the cookie lasts. Without it, the cookie goes away when the browser closes |
| `httpOnly` | `true` | Scripts on the page can't read it |
| `secure` | `true` | Only sent over HTTPS |
| `sameSite` | `'lax'` | If other websites can send it along. `'strict'` is never, `'none'` is always |
| `path` | `'/'` | Which part of your website gets it |
| `domain` | | Set this to share it with your subdomains |

> [!IMPORTANT]
> If a cookie isn't saved while you're developing, it's probably `secure`. Not every browser accepts those from `http://localhost`, and none do from an address like `http://192.168.1.10`. Use something like `secure: process.env.NODE_ENV === 'production'` then.

To remove a cookie, use `withoutCookie` with the same options. It's nice to keep those in one place:

```js
const session = { name: 'session', sameSite: 'strict' }

function login () {
  return withCookie({ ...session, value: randomUUID() }, redirect(303, '/account'))
}

function logout () {
  return withoutCookie(session, redirect(303, '/'))
}
```

> [!WARNING]
> Users can change their cookies. For a login, use a long random id like `randomUUID()` from `node:crypto`, and look up who it belongs to in your database. Never put something like `admin=true` in there

#### Showing a message once

To show something like "Saved!" after you move a user to another page, put it in a cookie and remove it as soon as it's shown:

```js
const message = { name: 'message', sameSite: 'strict' }

function saveNote () {
  return withCookie({ ...message, value: 'Saved!', maxAge: 60 }, redirect(303, '/notes'))
}

function listNotes (request) {
  const { message: text } = parseCookies(request)
  const response = send(200, html`
    ${text && html`<p role="status">${text}</p>`}
    <h1>Your notes</h1>
  `)

  return text ? withoutCookie(message, response) : response
}
```

### Streams

A stream sends data piece by piece, so you don't need all of it in memory:

```js
import { Readable } from 'node:stream'

async function * toCsv (users) {
  yield 'id,name\n'

  for await (const { id, name } of users) {
    yield `${id},${name}\n`
  }
}

function exportUsers () {
  const csv = Readable.from(toCsv(findAllUsers()))

  return withHeaders({ 'content-type': 'text/csv; charset=utf-8' }, send(200, csv))
}
```

- Octoris doesn't know what is in a stream, so set the content type yourself
- When a user leaves early, the stream is closed for you
- When a stream fails halfway, the connection is cut. The status was already sent by then, so it is too late for a 500

> [!TIP]
> To send files from a folder, use [`serveStatic`](06-static-files.md). It takes care of content types, caching and missing files.

#### Sending a lot of rows

Every `yield` is sent by itself, and that adds up. When you have a lot of rows, read them in groups and send each group as one piece:

```js
function toLine ({ id, name }) {
  return `${id},${name}\n`
}

async function * toCsv (groups) {
  yield 'id,name\n'

  for await (const users of groups) {
    yield users.map(toLine).join('')
  }
}

function exportUsers () {
  // Gives back arrays of 1,000 users
  const csv = Readable.from(toCsv(findUsersInGroups(1000)))

  return withHeaders({ 'content-type': 'text/csv; charset=utf-8' }, send(200, csv))
}
```

In our [log explorer](https://github.com/octoris/log-explorer-example), an export of a million rows took 15 seconds row by row, and 3.4 seconds in groups of 1,000.

#### Streams with Kyanite

A stream can come from any tool you like. With [Kyanite](https://kyanite.dusty.codes) you build it out of small steps that you can reuse and test by themselves:

```js
import { filter, into, map, through } from 'kyanite'

const toPieces = through([
  map(into('', [filter(user => user.active), map(toLine)]))
])

async function * toCsv (groups) {
  yield 'id,name\n'
  yield * toPieces(groups)
}
```

`into` runs the steps over one group and joins the lines, and `through` does that for every group that comes in. It was just as fast as the version above in the log explorer.

The steps start over for every group, so something like `take(10)` would take 10 from each of them.

## Leaving out an argument

`send`, `json`, `redirect` and `withHeaders` all wait for their last argument, so you can make your own helpers out of them:

```js
const ok = json(200)
const notFound = json(404)
const noStore = withHeaders({ 'cache-control': 'no-store' })

ok({ id: 1 })
notFound({ error: 'There is no user with that id' })
noStore(ok({ id: 1 }))
```
