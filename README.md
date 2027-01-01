<h1 align="center">
  <img alt="Octoris" src="https://user-images.githubusercontent.com/8997380/49382441-6a3a9280-f6e4-11e8-93b0-675e6f77112f.png">
</h1>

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
- **Easy to test**, call your app with a request and look at the response. [No server, no mocks](#easy-to-test)
- **Handlers are just functions** that take a request and return a response
- **Middleware is just function composition**
- **No dependencies**, installing Octoris adds one package under 200 kB, the smallest in [our benchmarks](https://github.com/octoris/core/tree/main/benchmarks#size)
- **Fast**, it keeps up with Hono and uses over 30% less CPU than Express in [our benchmarks](#performance)
- **Streams are just another body** checkout this app that [exports a million rows](#a-million-rows) with one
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

New here? [Getting started](https://octoris.dusty.codes/getting-started.html) builds a small app with you, one step at a time.

## Easy to test

An app is a function that takes a request and returns a response, and both of them are plain objects, so your test can just call the function:

```js
import assert from 'node:assert/strict'
import { test } from 'node:test'

test('gets a user', async () => {
  const response = await app({ method: 'GET', path: '/users/1' })

  assert.deepEqual(response, json(200, { id: '1' }))
})
```

You don't need to start a server, mock anything or install another package. There is more in the [testing guide](https://octoris.dusty.codes/testing.html).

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

## Guides

| Guide | What's in it |
|---|---|
| [Getting started](https://octoris.dusty.codes/getting-started.html) | Build a small api, from an empty folder to a test |
| [Routes](https://octoris.dusty.codes/routes.html) | Paths, params and groups |
| [Requests and responses](https://octoris.dusty.codes/requests-and-responses.html) | Reading bodies and uploads, and sending JSON, pages, redirects and streams |
| [Middleware](https://octoris.dusty.codes/middleware.html) | Using it on routes or your whole app, CORS and security headers |
| [Writing middleware](https://octoris.dusty.codes/writing-middleware.html) | Logging, logins and anything else around your handlers |
| [Static files](https://octoris.dusty.codes/static-files.html) | Serving files, websites and single page apps |
| [Errors and shutting down](https://octoris.dusty.codes/errors-and-shutting-down.html) | What happens when things go wrong |
| [Testing](https://octoris.dusty.codes/testing.html) | Testing apps, handlers and middleware |
| [TypeScript](https://octoris.dusty.codes/typescript.html) | The types that come with Octoris |
| [Migrating from 0.4](https://octoris.dusty.codes/migrating-from-0.4.html) | What changed, and what to use instead |

Every function is in the [documentation](https://octoris.dusty.codes/documentation.html), with an example.

Want to see a whole app? The [notes example](https://github.com/octoris/core/tree/main/examples/notes) has accounts, forms, a database, a JSON API and tests. The [log explorer](https://github.com/octoris/log-explorer-example) shows how to import, search and export a lot of data.

## A million rows

This is the [log explorer](https://github.com/octoris/log-explorer-example), an app made with Octoris. It exports a million requests from a database in three ways and in real time:

![A recording of the log explorer. Loading everything into memory stops the server from answering for almost 5 seconds. Streaming the same file keeps every answer within 10 ms.](https://raw.githubusercontent.com/octoris/log-explorer-example/main/images/benchmark.gif)

- **Everything in memory** uses almost 1.5 GB and holds up the whole line for almost 5 seconds
- **As a stream** the same file stays around 100 MB, so we don't cap out our memory and other pages still open within 10 ms

This is what streams do in any good framework.

In Octoris you return one like any other body, and [the guide](https://octoris.dusty.codes/requests-and-responses.html#streams) shows how to make one.

You can also [run the log explorer yourself](https://github.com/octoris/log-explorer-example#running-it).

## Performance

![Server time per request](https://raw.githubusercontent.com/octoris/core/main/benchmarks/results/requests.svg)

Fastify has had plenty of amazing optimizations built into it over the years, and fastify is always a fantastic choice for an http framework.

Octoris falls just a little behind in terms of speed, I've traded some of that for reliability, ease of use, and size.

For most apps, the difference is far smaller than a single database query, you can See [how this was measured](https://github.com/octoris/core/tree/main/benchmarks), and run it yourself.

![Installed size and number of packages](https://raw.githubusercontent.com/octoris/core/main/benchmarks/results/size.svg)

## Reliability and safety

These work without any setup:

- Request bodies have a size limit, and anything over it is thrown away instead of kept in memory
- Static files can't be used to read anything outside of their folder, and hidden files stay hidden
- When a handler throws, users never see the error itself
- Values in an `html` template are escaped, so users can't add their own scripts to your pages
- A failing handler or stream doesn't stop your server
- Files and streams are closed when a user leaves early
- Conflicting routes and wrong options throw when your app starts, so a user won't run into them

Every change is tested by [attacking a real server](https://github.com/octoris/core/blob/main/tests/hostile.spec.js) with random garbage, hidden requests, injected headers, prototype pollution and input that is made to be slow.

However, Octoris has not had a professional security audit. Things like authentication, rate limiting and security headers are up to your app.

## Contribute

The [roadmap](https://github.com/octoris/core/blob/main/ROADMAP.md) shows what we are working on before 1.0.

[Checkout the contribute file here](https://github.com/octoris/core/blob/main/.github/CONTRIBUTING.md)

Please check this file regularly as it is **Subject to change** and **updated** as the project continues to develop and grow!
