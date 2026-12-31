# Routes

A route connects a path to a handler:

```js
GET('/users', listUsers)
```

There is a function for each method: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS` and `TRACE`.

Give your routes to `router`, and you have an app:

```js
import { GET, POST, json, router } from 'octoris'

const users = [{ id: '1', name: 'jim' }]

function listUsers () {
  return json(200, users)
}

function createUser () {
  return json(201, { id: '2' })
}

const app = router([
  GET('/users', listUsers),
  POST('/users', createUser)
])
```

## Paths

| Path | Matches | Params |
|---|---|---|
| `/users/me` | `/users/me` | |
| `/users/:id` | `/users/1` | `{ id: '1' }` |
| `/files/*` | `/files/a/b.txt` | `{ '*': 'a/b.txt' }` |

- Upper and lower case are different, so `/users` does not match `/Users`
- A slash at the end makes no difference, `/users/` and `/users` are the same route
- Write paths the way you would read them

## Params

A part that starts with `:` matches anything in that spot. Your handler finds the value in `params`:

```js
GET('/users/:userId/posts/:postId', ({ params }) => json(200, params))

// GET /users/1/posts/2
// { userId: '1', postId: '2' }
```

Params are always strings, and they are already decoded.

A user can put anything in there, so check a value before you use it:

```js
function getUser ({ params }) {
  const id = Number(params.id)

  if (!Number.isInteger(id)) {
    return json(400, { error: 'The id has to be a number' })
  }

  return json(200, { id })
}
```

Since Octoris does not support optional params, you should use two routes instead, they can share a handler:

```js
function listPosts ({ params }) {
  const year = params.year ?? 'every year'

  return json(200, { year })
}

const app = router([
  GET('/posts', listPosts),
  GET('/posts/:year', listPosts)
])

// GET /posts
// { year: 'every year' }

// GET /posts/2026
// { year: '2026' }
```

## Matching the rest of a path

A `*` at the end matches everything that is left, and you find it in `params['*']`:

```js
GET('/files/*', ({ params }) => json(200, { file: params['*'] }))
```

It also matches when nothing is left, so `/files` gives you an empty string.

> [!WARNING]
> Don't use this value to read files yourself, because it can contain things like `../`. That's what [`serveStatic`](06-static-files.md) is for

## Which route wins

The order of your routes doesn't matter! The most exact path always wins:

1. Exact text, like `/users/me`
2. Params, like `/users/:id`
3. The rest of a path, like `/users/*`

When two routes would match the same requests, such as `/users/:id` and `/users/:name`, Octoris throws an error when your app starts. You find out right away, and your users never do.

## Groups

Use `group` when routes start with the same path:

```js
group('/users', [
  GET('/', listUsers), // => /users
  GET('/:id', getUser) // => /users/:id
])
```

A group can also have other groups in it:

```js
const app = router([
  group('/api', [
    group('/users', [
      GET('/', listUsers), // => /api/users
      GET('/:id', getUser) // => /api/users/:id
    ])
  ])
])
```

## Routes are plain data

`GET('/users', listUsers)` doesn't register anything, it only gives you an object:

```js
{ method: 'GET', path: '/users', handler: listUsers }
```

A group is just a list of those, this means you don't need anything special to work with routes, regular JavaScript will do.

Keep them in their own file:

```js
// users.js
export const userRoutes = group('/users', [
  GET('/', listUsers),
  GET('/:id', getUser)
])

// app.js
const app = router([
  GET('/', home),
  userRoutes
])
```

Only add some of them when you need to:

```js
const app = router([
  GET('/', home),
  isDev ? GET('/debug', debug) : []
])
```

Or wrap every handler in a list with middleware:

```js
const app = router([
  GET('/', home),
  wrap(requireUser, userRoutes)
])
```

## When nothing matches

Octoris answers these for you:

| Status | When |
|---|---|
| 404 | No route has this path |
| 405 | The path exists, but not for this method. The `Allow` header lists the ones that do |
| 400 | The path is not encoded correctly, like `/%zz` |

To answer a 404 yourself, give `router` a `notFound` handler:

```js
function notFound ({ path }) {
  return path.startsWith('/api/')
    ? json(404, { error: 'There is nothing here' })
    : send(404, '<h1>Nothing to see here</h1>')
}

const app = router([
  GET('/', home),
  group('/api', apiRoutes)
], { notFound })
```

It's a normal handler, so it can use [middleware](04-middleware.md) too.

It only runs when no route has that path. A handler that returns its own 404, like for a user that doesn't exist, is left alone.

## HEAD requests

A `HEAD` request asks for the headers without the body. Your `GET` routes answer those too, so you only need `HEAD` when you want to do something different.
