<p align=center>
  <a href="#" title="Octoris Repo">
    <img alt="Octoris Logo" src="https://user-images.githubusercontent.com/8997380/49382441-6a3a9280-f6e4-11e8-93b0-675e6f77112f.png">
  </a>
</p>

<p align=center>
  <a href="https://npmjs.com/package/octoris">
    <img alt="NPM version" src="https://img.shields.io/npm/v/octoris?style=flat-square" />
  </a>
  <a href="https://npmjs.com/package/octoris">
    <img alt="License" src="https://img.shields.io/npm/l/octoris?style=flat-square" />
  </a>
  <a href="https://github.com/octoris/core/actions/workflows/ci.yml">
    <img alt="Build Status" src="https://img.shields.io/github/actions/workflow/status/octoris/core/ci.yml?branch=main&style=flat-square" />
  </a>
</p>

<p align=center>
  <a href="https://github.com/standard/standard">
    <img alt="Standard Js" src="https://cdn.rawgit.com/standard/standard/master/badge.svg">
  </a>
</p>

A small, functional http framework for Node.js with no dependencies.

- **Routes, requests and responses are plain data**, so they are easy to read, reuse and test
- **Handlers are just functions** that take a request and return a response
- **Middleware is just function composition**
- **No dependencies**, installing Octoris adds one package under 100 kB, the smallest in [our benchmarks](benchmarks#size)
- **Fast**, it keeps up with Hono and uses over 30% less CPU than Express in [our benchmarks](#performance)
- **Kind errors**, when something is wrong [Octoris has your back](#octoris-has-your-back)
- **Careful by default**, and [tested against hostile input](#reliability-and-safety)

## Install

Octoris needs Node.js 24 or newer.

```
npm i octoris
```

## Usage

```js
import { GET, POST, group, json, listen, router, send } from 'octoris'

function home () {
  return send(200, 'Hello Home!')
}

function listUsers () {
  return json(200, [{ id: '1' }])
}

function getUser ({ params }) {
  return json(200, { id: params.id })
}

function createUser () {
  return json(201, { id: '2' })
}

const app = router([
  GET('/', home),
  group('/users', [
    GET('/', listUsers),
    GET('/:id', getUser),
    POST('/', createUser)
  ])
])

const { url } = await listen({ port: 3000 }, app)

console.log(`Server listening on ${url}`)
```

### Routes

| Path | Matches | Params |
|---|---|---|
| `/users/me` | `/users/me` | |
| `/users/:id` | `/users/1` | `{ id: '1' }` |
| `/files/*` | `/files/a/b.txt` | `{ '*': 'a/b.txt' }` |

Exact paths win over params, and params win over `*`, regardless of the order you define them. Conflicts throw an error when your app starts.

### Requests

Handlers get a plain object, and can be async:

- `method`, `path`, `params`, `query` and `headers`
- `raw`: the Node.js request

### Request bodies

Wrap a handler in `withBody` to get a `body` on the request. It works on one route, or on your whole app:

```js
function createUser ({ body }) {
  return json(201, { name: body.name })
}

POST('/users', withBody({}, createUser))

listen({ port: 3000 }, withBody({ limit: 10_000 }, app))
```

JSON, url encoded forms and plain text are supported, picked by the content type. The `limit` is in bytes and is 1 MB by default. When a body can't be used, the user gets a 400, 413 or 415 and your handler does not run.

### Static files

```js
GET('/files/*', serveStatic({ root: 'public' }))
```

Folders are answered with their `index.html`, while anything trying to reach outside of root cannot

Browser caching and partial downloads, like skipping around in a video, work without any setup.

- `root`: the folder to serve. A relative path starts from where you run your app
- `maxAge`: how many seconds browsers can use a file without checking for a new one, 0 by default
- `dotfiles`: set to `true` to serve files that start with a dot, like `.well-known`

### Responses

```js
send(200, 'Hello') // text, bytes or a stream
json(200, { id: 1 })
redirect(302, '/login')
withHeaders({ 'Cache-Control': 'no-store' }, json(200, { id: 1 }))
```

Each of these returns `{ status, headers, body }`. They are also curried, so `const ok = send(200)` gives you a function that waits for the body.

### Middleware

Middleware takes a handler and returns a new one

An app is a handler too, so the same function can wrap one route or all of them:

```js
function withLogging (handler) {
  return async request => {
    const response = await handler(request)

    console.log(request.method, request.path, response.status)

    return response
  }
}

listen({ port: 3000 }, withLogging(app))
```

### Errors

When a handler throws, Octoris prints the error and answers with a 500. Use `onError` to do something else:

```js
listen({
  port: 3000,
  onError: (error, request) => json(500, { error: 'Something went wrong' })
}, app)
```

### Shutting down

You don't have to do anything for this, `Ctrl+C` stops your server like any other Node.js program.

In production you may want running requests to finish first, for example when a new version is deployed.

This is what the `close` function from `listen` is for. It stops taking new requests, lets the running ones finish, and cuts off anything that is left after 10 seconds:

```js
const { close } = await listen({ port: 3000 }, app)

process.once('SIGTERM', () => close({ timeout: 10_000 }))
```

### Testing

You don't need a server to test an app, call it with a request:

```js
const response = await app({ method: 'GET', path: '/users/1' })

// { status: 200, headers: { 'content-type': 'application/json' }, body: '{"id":"1"}' }
```

### TypeScript

Types definitons are also here, and they're made from the same comments from the code

Handlers know their params from the path:

```ts
GET('/users/:id', ({ params }) => json(200, params.id)) // params.id is a string
```

When you write a handler on its own, give `OctorisRequest` the path. Add to it for anything your middleware puts on the request:

```ts
import type { OctorisRequest } from 'octoris'

function getUser ({ params, user }: OctorisRequest<'/users/:id'> & { user: string }) {
  return json(200, { id: params.id, user })
}
```

You also need `@types/node` in your project, because Octoris uses the types from Node.js.

## Octoris has your back

Everyone makes mistakes, and an error should help you fix them. Inspired by the [Elm](https://elm-lang.org) compiler, Octoris tells you what went wrong, what it should look like, and what probably caused it.

Say you forget an `await` in your middleware:

```js
function withoutCache (handler) {
  return async request => withHeaders({ 'cache-control': 'no-store' }, handler(request))
}
```

This is what you get:

```
TypeError: I need a response to add headers to, but I got a promise.

Try something like this:

    withHeaders({ 'cache-control': 'no-store' }, await handler(request))

Hint: Is there an await missing? Handlers can be async, so middleware has to wait for them.
```

- **Most mistakes show up when your app starts**, like a missing handler, two routes that match the same requests, or a path that can never match
- **The error points at your code**, the stack trace starts at the line with the mistake whenever it can
- **These messages are only for you**, your users get a plain 500

Did you run into an error that wasn't helpful? [Let us know](https://github.com/octoris/core/issues), we see that as a bug!

## Performance

![Server time per request](benchmarks/results/requests.svg)

Fastify has had plenty of amazing optimizations built into it over the years, and fastify is always a fantastic choice for an http framework.

Octoris falls just a little behind in terms of speed, I've traded some of that for reliability, ease of use, and size.

For most apps, the difference is far smaller than a single database query, you can See [how this was measured](benchmarks), and run it yourself.

![Installed size and number of packages](benchmarks/results/size.svg)

## Reliability and safety

These work without any setup:

- Request bodies have a size limit, and uploads that go over it are stopped early
- Static files can't be used to read anything outside of their folder, and hidden files stay hidden
- When a handler throws, users never see the error itself
- A failing handler or stream doesn't stop your server
- Files and streams are closed when a user leaves early
- Conflicting routes and wrong options throw when your app starts, so a user won't run into them

Every change is tested by [attacking a real server](tests/hostile.spec.js) with random garbage, hidden requests, injected headers, prototype pollution and input that is made to be slow.

However, Octoris has not had a professional security audit. Things like authentication, rate limiting and security headers are up to your app.

## Documentation

The [documentation site](https://octoris.gitbook.io/octoris) still covers Octoris 0.4, and will be updated for the api above.

Coming from an older version? Read [migrating from 0.4](guides/09-migrating-from-0.4.md).

## Official Middleware

Here is a list of official released middleware for Octoris

> [!NOTE]
> This was made for Octoris 0.4 and is being updated, it does not work with the api above yet. Static files and body parsing are built in now.

- [multipart](https://github.com/octoris/multipart)

## Contribute

[Checkout the contribute file here](https://github.com/octoris/core/blob/main/.github/CONTRIBUTING.md)

Please check this file regularly as it is **Subject to change** and **updated** as the project continues to develop and grow!
