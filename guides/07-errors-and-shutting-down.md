# Errors and shutting down

Things go wrong in every app. This guide shows what happens when they do, and how to stop your server without cutting anyone off.

## Return what you expect, throw what you don't

When you know something can happen, like a missing user, return a response for it:

```js
async function getUser ({ params }) {
  const user = await findUser(params.id)

  return user ? json(200, user) : json(404, { error: 'There is no user with that id' })
}
```

When there is something you don't expect, like a database that is gone, then go and throw that error! You don't need a `try` and `catch` in every handler for those, Octoris catches them for you.

## When a handler throws

By default Octoris does the basics:

- It prints the error in your terminal
- It answers with a plain 500
- The rest of the app keeps on chugging down the tracks

Use `onError` to do something else:

```js
listen({
  port: 3000,
  onError: (error, request) => {
    console.error(request.method, request.path, error)

    return json(500, { error: 'Something went wrong' })
  }
}, app)
```

It gets the error and the request, and gives back a response. It can be async too, for example to report the error somewhere.

> [!IMPORTANT]
> With your own `onError`, Octoris doesn't print the error anymore. Make sure you print or report it yourself, or you won't know that something is broken.

When handling errors, logging, and feedback some things to keep in mind from Octoris:

- **The request is the original one**, so anything your middleware added, like `user`, isn't there
- **404s and 405s don't end up here**
- **Your response is sent as it is**, so leave `error.message` out of it. The plain 500 hides those details from your users, your own response has to do the same
- **If `onError` fails too**, Octoris has your back and prints that error then answers with a plain 500

### Sending errors to a logging service

A printed error takes up several lines, and some services turn every line into its own entry. Print it as JSON to keep it in one piece:

```js
import { inspect } from 'node:util'

function onError (error, { method, path }) {
  console.error(JSON.stringify({
    level: 'error',
    time: new Date().toISOString(),
    method,
    path,
    code: error?.code,
    message: error?.message,
    details: inspect(error)
  }))

  return json(500, { error: 'Something went wrong' })
}

listen({ port: 3000, onError }, app)
```

- `details` has the whole error, including the stack trace and what caused it
- The query and headers are left out on purpose, because they can have passwords or tokens in them

### When it's too late for a 500

The status is the first thing that gets sent. When a stream fails halfway, the user already got a 200.

Octoris cuts the connection instead, so the user can tell that something is missing. Your `onError` still gets the error, but its response isn't sent.

### Errors outside of a handler

Octoris can only catch what your handler waits for. If you start something and don't `await` it, an error in there stops your whole server, like in any other Node.js program:

```js
function createUser ({ body }) {
  sendWelcomeEmail(body.email).catch(console.error)

  return json(201, { email: body.email })
}
```

The `catch` is what keeps your server running when the email can't be sent.

## Mistakes in your code

When you use Octoris in a way that can't work, you get an error that explains how to fix it. Most of these show up as soon as your app starts: [Here is what that looks like](https://github.com/octoris/core#octoris-has-your-back).

Every one of them has a `code` too, so you can search your logs for it or get an alert.

And if messaging ever changes or expands, the code will always be the same.

| Code | What is wrong |
| --- | --- |
| `OCTORIS_NO_RESPONSE` | A handler or middleware didn't give back a response, often because of a missing `return` or `await` |
| `OCTORIS_STREAM_CLOSED` | A stream was already closed before it could be sent |
| `OCTORIS_INVALID_BODY` | `send` or `json` got something it can't send |
| `OCTORIS_INVALID_STATUS` | The status isn't one that can be used there |
| `OCTORIS_INVALID_HEADERS` | `withHeaders` didn't get an object with headers |
| `OCTORIS_INVALID_COOKIE` | A cookie has an option that can't work, or browsers would drop it |
| `OCTORIS_INVALID_URL` | `redirect` didn't get a url |
| `OCTORIS_INVALID_HTML` | `html` or `unsafeHtml` got something it can't show |
| `OCTORIS_UNSAFE_HTML` | A value in an `html` template is in a place that can't be made safe |
| `OCTORIS_ROUTE_CONFLICT` | Two routes match the same requests |
| `OCTORIS_INVALID_PATH` | The path of a route can't work |
| `OCTORIS_INVALID_ROUTES` | Something in a list of routes isn't a route |
| `OCTORIS_INVALID_HANDLER` | A handler is missing or isn't a function |
| `OCTORIS_INVALID_MIDDLEWARE` | Middleware is missing, or doesn't give back a handler |
| `OCTORIS_INVALID_OPTIONS` | An option is missing or has the wrong value |
| `OCTORIS_INVALID_APP` | `listen` or `toListener` didn't get an app |

## Changing the answers from Octoris

Octoris answers some requests by itself, like a 405 for the wrong method or a 400 for a body that is broken. Those are plain text, and have a `reason`:

```js
{
  status: 405,
  headers: { … },
  body: 'PUT is not allowed here',
  reason: 'PUT is not allowed here'
}
```

Answers from your handlers don't have one, so middleware can tell them apart. This turns them into JSON:

```js
function withJsonErrors (handler) {
  return async request => {
    const response = await handler(request)

    if (!response.reason) {
      return response
    }

    const headers = { ...response.headers, 'content-type': 'application/json' }

    return withHeaders(headers, json(response.status, { error: response.reason }))
  }
}

listen({ port: 3000 }, withJsonErrors(app))
```

The other headers are kept, because a 405 also tells which methods are allowed. Put this around your whole app, because the 405 comes from the router. The `reason` itself is never sent.

## When the server can't start

`listen` rejects when something is wrong, like a port that is already taken. Without a `catch`, Node.js prints the error and stops, which is usually what you want.

To do something else, catch it:

```js
try {
  await listen({ port: 3000 }, app)
} catch (error) {
  if (error.code !== 'EADDRINUSE') {
    throw error
  }

  console.error('Port 3000 is already taken, is your app still running somewhere?')
  process.exitCode = 1
}
```

## Shutting down

In production that would cut off anyone who is waiting for an answer, each time you put a new version online. Most hosting platforms send your app a `SIGTERM` first, and give it some time to finish.

That's what `close` is for:

```js
const { close } = await listen({ port: 3000 }, app)

process.once('SIGTERM', () => close())
```

It stops taking new requests, and lets the running ones finish. Anything that is left after 10 seconds is cut off to help prevent hanging, or slow downloads from blocking.

Change that with `timeout`, in milliseconds:

```js
close({ timeout: 30_000 })
```

Keep it shorter than the time your platform gives you, or your app gets stopped before it is done.

### Live updates

Some responses never finish by themselves, like one that keeps sending live updates to a page. `close` can't tell those apart from a slow download, so it waits the full 10 seconds for them.

End them yourself before you call `close`, with an `AbortController`:

```js
import { Readable } from 'node:stream'
import { setTimeout } from 'node:timers/promises'

const stopping = new AbortController()

async function * sendVisitors () {
  while (!stopping.signal.aborted) {
    yield `data: ${countVisitors()}\n\n`

    // Stops waiting as soon as the server is stopping
    await setTimeout(1000, undefined, { signal: stopping.signal }).catch(() => {})
  }
}

function getVisitors () {
  const updates = Readable.from(sendVisitors())

  return withHeaders({ 'content-type': 'text/event-stream' }, send(200, updates))
}

process.once('SIGTERM', () => {
  stopping.abort()

  return close()
})
```

The page reads them with [`EventSource`](https://developer.mozilla.org/en-US/docs/Web/API/EventSource), which connects again by itself once your new version is online.

### Cleaning up

`close` gives you a promise, so you can wait for the last request before you close things like a database:

```js
process.once('SIGTERM', async () => {
  await close()
  await database.end()
})
```

> [!NOTE]
> Node.js should stop by itself when nothing is left to do, so if your app keeps going, something like a timer or another connection is still open
