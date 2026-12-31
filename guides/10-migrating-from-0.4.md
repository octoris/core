# Migrating from 0.4

The api was redesigned around one idea: routes, requests and responses are plain data, and everything else is a function because we love functions here.

This guide shows what changed and what to use instead.

## Before you start

- Octoris now needs Node.js 24 or newer
- Octoris is an ES module. `import` is recommended, but `require('octoris')` still works
- You can only import from `octoris` itself, not from files inside of it
- `@octoris/body-parser` is now [built in](#request-bodies)
- `@octoris/static` is now [built in](#static-files)
- `@octoris/multipart` is now [built in](#file-uploads)

> [!CAUTION]
> Please move away from `@octoris/static` as soon as you can. It lets anyone read files outside of the public folder

## The same app, before and after

Before:

```js
const { listen, router, response, methods } = require('octoris')
const { composeRoutes, route, fixed, param } = router
const { send, json } = response
const { GET } = methods

function addUser (ctx) {
  ctx.user = 'jim'

  return ctx
}

function home (ctx) {
  return send(200, `Hello ${ctx.user}!`)
}

function getUser (ctx) {
  return json(200, JSON.stringify({ id: ctx.params.id }))
}

const homeRoute = route([fixed('/')], [GET(home)])
const userRoute = route([fixed('users'), param('id')], [GET(getUser)])

const app = composeRoutes({ logger: false }, [homeRoute, userRoute], [addUser])

listen({ port: 3000 }, app)
  .then(addr => console.log(`Server listening on ${addr}`))
  .catch(console.error)
```

After:

```js
import { GET, json, listen, router, send } from 'octoris'

function withUser (handler) {
  return request => handler({ ...request, user: 'jim' })
}

function home ({ user }) {
  return send(200, `Hello ${user}!`)
}

function getUser ({ params }) {
  return json(200, { id: params.id })
}

const app = router([
  GET('/', home),
  GET('/users/:id', getUser)
])

const { url } = await listen({ port: 3000 }, withUser(app))

console.log(`Server listening on ${url}`)
```

## Watch out for these

> [!WARNING]
> These changes are easy to miss, because the function names stayed the same

- **`json` turns data into a string for you.** Remove your own `JSON.stringify` calls, or the data gets encoded twice
- **`redirect` takes a status first.** `redirect('/login', '')` is now `redirect(302, '/login')`
- **`listen` gives back an object.** Use `const { url, server, close } = await listen(...)` instead of an address string
- **`send` is stricter.** The status has to be a number, and the body has to be a string, bytes or a stream
- **Only strings are sent as html.** Read html files as text with `readFile(file, 'utf8')`, or set the content type with `withHeaders`

## Routes

| 0.4 | Now |
|---|---|
| `route([fixed('users')], [GET(list)])` | `GET('/users', list)` |
| `route([fixed('users'), param('id')], [GET(one)])` | `GET('/users/:id', one)` |
| `route(['users'], [GET(list), POST(create)])` | `GET('/users', list)`, `POST('/users', create)` |
| `route([all()], [GET(notFound)])` | `router(routes, { notFound })` |
| `concatRoutes([root], routes)` | `group('/root', routes)` |
| `composeRoutes(options, routes, middleware)` | `router(routes)` |

A `group` goes right next to your [other routes](02-routes.md#groups):

```js
const app = router([
  GET('/', home),
  group('/users', [
    GET('/', listUsers),
    GET('/:id', getUser)
  ])
])
```

`CONNECT` was removed, because Node.js never sends those requests to a normal handler.

## Handlers

Handlers get a `request` instead of a `ctx`, and return a response instead of writing to one.

| 0.4 | Now |
|---|---|
| `ctx.request` | `request.raw` |
| `ctx.request.method` | `request.method` |
| `ctx.request.headers` | `request.headers` |
| `ctx.pathName` | `request.path` |
| `ctx.fullPath` | `request.raw.url` |
| `ctx.params` | `request.params`, now url decoded |
| `ctx.query` | `request.query` |
| `ctx.search`, `ctx.urlSearchParams` | Use `request.query`, or read `request.raw.url` |
| `ctx.hash` | Removed, browsers never send it |
| `ctx.logger` | Removed to allow you to use your own logger |
| `ctx.response` | Removed, return a response |

Headers are part of the response you return:

```js
function report () {
  return withHeaders({ 'Content-Type': 'text/csv' }, send(200, 'a,b,c'))
}
```

## Middleware

Middleware used to take a `ctx` and return it. Now it takes a handler and returns a new one, which means it can also answer early or change the response:

```js
function requireToken (handler) {
  return request => request.headers['x-token']
    ? handler(request)
    : json(401, { error: 'Missing token' })
}
```

The three places middleware could go are now all the same thing, wrapping a handler:

```js
// One route
GET('/account', requireToken(account))

// A list of routes
wrap(requireToken, group('/admin', routes))

// The whole app
listen({ port: 3000 }, requireToken(app))
```

A list like `[first, second]` becomes `compose(first, second)`.

## Request bodies

`withBody` replaces `json` and `form` from `@octoris/body-parser`. One function handles both, along with plain text, by looking at the content type:

```js
// Before
composeRoutes({}, routes, [json({ limit: '1mb' })])

// After
withBody({ limit: 1_000_000 }, router(routes))
```

- The `limit` is a number of bytes, and is 1 MB for every type. Forms used to be limited to 56 KB
- `body` is `undefined` when nothing was sent, instead of an empty object
- JSON can be any value, like `strict: false` before. Check that you got an object if you need one
- Forms no longer turn `a[b]=1` into nested objects, the field is just named `a[b]`
- Compressed bodies are not supported and get a 415
- Broken or oversized bodies get a 400 or 413 instead of a 500

## File uploads

`withUpload` replaces `@octoris/multipart`:

```js
// Before
composeRoutes({}, routes, [multipart({ maxSize: 5, uploadDir: './tmp' })])

// After
POST('/photos', withUpload({ limit: 5_000_000 }, savePhoto))
```

- `files` is an object with a list for every name in the form, instead of one list with everything
- Each file is a normal `File`. Use `file.name` instead of `filename`, and `await file.bytes()` instead of `data`
- `maxSize` is now `limit`. It is a number of bytes for the whole form, and it is 10 MB by default
- `uploadDir` was removed, [save the files in your handler](03-requests-and-responses.md#file-uploads) and pick your own names for them
- `mimeTypes` was removed, because users can send any type they want. You can still look at `file.type` in your handler

> [!CAUTION]
> `@octoris/multipart` did not check `maxSize` for the whole file, `uploadDir` could save only a part of it, and a broken upload could stop your server. Please move away from it as soon as you can

## Static files

`serveStatic` replaces `@octoris/static`. It is a handler for a route now, instead of middleware for the whole app:

```js
// Before
composeRoutes({}, routes, [serve('public')])

// After
GET('/public/*', serveStatic({ root: 'public' }))
```

- The route decides the url, so it no longer has to match the name of the folder
- Missing files get a 404 instead of a 500
- Files that start with a dot are hidden, unless you set `dotfiles: true`

## Logging and errors

The `logger` option is gone, so you can use any logger you like. Wrap your app in [middleware](04-middleware.md) to log every request, the first example in there does exactly that.

Errors are printed and answered with a 500. Pass `onError` to `listen` to [do something else](07-errors-and-shutting-down.md#when-a-handler-throws).

## Testing

`debug.inject` is gone, [call your app](08-testing.md) instead:

```js
const response = await app({ method: 'GET', path: '/users/1' })
```

`debug.toPairs`, `debug.convertMap` and everything in `utils` were for working with route Maps. Routes are plain objects now, so there is nothing to replace them with.

## Behavior that changed

- Routes that share the start of a path no longer overwrite each other
- Exact paths win over params, and params win over `*`, no matter the order
- Two routes for the same method and path throw an error when the app starts
- A path that exists but not for that method gets a 405 instead of a 500
- `/users/` and `/users` are the same route
- `GET` routes also answer `HEAD` requests
