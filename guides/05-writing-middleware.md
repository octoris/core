# Writing middleware

[Middleware](04-middleware.md) is a function that takes a handler and returns a new one:

```js
function withLogging (handler) {
  return async request => {
    const response = await handler(request)

    console.log(request.method, request.path, response.status)

    return response
  }
}
```

Because you decide when the handler runs, you can do something before it, after it, or not run it at all.

## What runs when

Middleware has an outside and an inside, and they don't run at the same time:

```js
function withLogging (handler) {
  // Out here runs once for every handler you wrap, when your app starts

  return async request => {
    // In here runs for every request

    return handler(request)
  }
}
```

Do slow things that never change on the outside, like reading a file or preparing a regex, so your users don't have to wait for them.

## Changing the response

Wait for the response, and return a new one:

```js
function withoutCache (handler) {
  return async request => withHeaders({ 'cache-control': 'no-store' }, await handler(request))
}
```

Don't forget the `await`, since handlers can be async. If you do, [Octoris has your back](https://github.com/octoris/core#octoris-has-your-back).

### When you need the body

The `body` of a response isn't always a string. It can also be bytes, or a stream when somebody sends a file. So check what you got, and leave the rest alone:

```js
import { createHash } from 'node:crypto'
import { send, withHeaders } from 'octoris'

function withEtag (handler) {
  return async request => {
    const response = await handler(request)

    if (response.status !== 200 || typeof response.body !== 'string') {
      return response
    }

    const etag = `"${createHash('sha256').update(response.body).digest('base64url')}"`

    return request.headers['if-none-match'] === etag
      ? withHeaders({ etag }, send(304, ''))
      : withHeaders({ etag }, response)
  }
}

GET('/news', withEtag(news))
```

With this, a browser that already has the page gets a 304, and doesn't have to download it again.

> [!WARNING]
> Reading a stream uses it up, so there is nothing left to send after that

## Answering early

Return your own response, and the handler never runs. This one also adds the user to the request, so the handler can use it:

```js
function requireUser (handler) {
  return async request => {
    const user = await findUserByToken(request.headers.authorization)

    if (!user) {
      return json(401, { error: 'Please log in first' })
    }

    return handler({ ...request, user })
  }
}

function account ({ user }) {
  return json(200, { name: user.name })
}

const app = router([
  GET('/account', requireUser(account))
])
```

Give the handler a copy with `{ ...request, user }`, instead of changing the request itself.
After all, direct mutations can be stinky, and this keeps a handler seeing only what's given to it.

## Taking options

When your middleware needs options, write a function that takes them and returns the middleware:

```js
function requireRole (role) {
  return handler => request => request.user.role === role
    ? handler(request)
    : json(403, { error: 'You are not allowed to do this' })
}

GET('/admin', requireUser(requireRole('admin')(dashboard)))
```

`requireRole` counts on `user` being there, so `requireUser` goes around it.

### Checking them

Check your options before you return the middleware. A mistake then stops your app when it starts, instead of showing up when a user opens the page:

```js
function requireRole (role) {
  if (typeof role !== 'string') {
    throw new TypeError('requireRole needs the name of a role, like requireRole(\'admin\')')
  }

  return handler => request => request.user.role === role
    ? handler(request)
    : json(403, { error: 'You are not allowed to do this' })
}
```

## Remembering things

Some middleware has to remember something between requests, like how many a user already sent. Keep that next to your options:

```js
import { json, withHeaders } from 'octoris'

function withRateLimit ({ max, seconds }) {
  const visits = new Map()
  let resetAt = 0

  return handler => request => {
    const now = Date.now()

    // Starting over also keeps the map from growing forever
    if (now >= resetAt) {
      visits.clear()
      resetAt = now + seconds * 1000
    }

    const address = request.raw?.socket.remoteAddress
    const count = (visits.get(address) ?? 0) + 1

    visits.set(address, count)

    return count > max
      ? withHeaders({ 'retry-after': Math.ceil((resetAt - now) / 1000) }, json(429, { error: 'Slow down a little' }))
      : handler(request)
  }
}

POST('/login', withRateLimit({ max: 10, seconds: 60 })(logIn))
```

Where you put `visits` means something here:

| Where | What happens |
|---|---|
| Next to the options | Everything you wrap with it counts together |
| Inside of `handler =>` | Every route counts on its own, because `wrap` gives each route its own copy |
| Inside of `request =>` | It starts over for every request, so it never remembers anything |

There are two things to know before you use this one:

- **It only knows about one process.** When you run your app more than once, each of them counts on its own, this is where something like Redis or a database come in to play
- **Behind a proxy, everyone has the same address.** Your proxy can put the real one in a header like `x-forwarded-for`. Remember though this header can be set by anyone, so you need to verify it was your proxy that did it

## When a handler throws

An error skips the rest of your middleware, and goes to `onError`. This means `withLogging` doesn't print anything for a request that ends in a 500.

Use `finally` for things that always have to happen:

```js
function withTiming (handler) {
  return async request => {
    const start = performance.now()

    try {
      return await handler(request)
    } finally {
      console.log(request.path, `${Math.round(performance.now() - start)} ms`)
    }
  }
}
```

Or use `catch` when you know what to do with an error:

```js
function withNotFound (handler) {
  return async request => {
    try {
      return await handler(request)
    } catch (error) {
      if (error.code === 'NOT_FOUND') {
        return json(404, { error: 'We could not find that' })
      }

      throw error
    }
  }
}
```

When you don't know the error, throw it again so it still ends up in `onError`.

> [!IMPORTANT]
> Both of these need the `await` after `return`. Without it, your middleware is already done before the handler is.

## Testing it

Give your middleware a small handler, and call the result with a request:

```js
test('asks strangers to log in', async () => {
  const handler = requireUser(() => send(200, 'Hello!'))
  const response = await handler({ method: 'GET', path: '/', headers: {} })

  assert.equal(response.status, 401)
})
```

## Picking a name

These are only habits, but they make it easy to see what a route does:

- **`with...`** adds something, like `withBody` and `withLogging`
- **`require...`** is for something the user must have, like `requireUser` and `requireRole`

## Sharing it

Did you make something that others can use? Put it on npm! It only takes a file with your function, and a `package.json`:

```json
{
  "name": "@your-name/octoris-rate-limit",
  "version": "1.0.0",
  "type": "module",
  "exports": {
    "types": "./index.d.ts",
    "default": "./index.js"
  },
  "files": ["index.js", "index.d.ts"],
  "keywords": ["octoris"],
  "peerDependencies": {
    "octoris": "^0.6.0"
  }
}
```

With `peerDependencies`, your package uses the same Octoris as the app it's in, instead of bringing its own. Add `octoris` to your `devDependencies` too, for your tests.

A small `index.d.ts` is enough for editors and TypeScript:

```ts
import type { Middleware } from 'octoris'

export function withRateLimit (options: { max: number, seconds: number }): Middleware
```

When you add something to the request, say what it is, like `Middleware<{ user: User }>`. Then handlers know about it as well.

A few things make it nicer to use:

- **Take the options first**, and give back normal middleware, so it works with `wrap` and `compose`
- **Say what you add to the request** in your README, and pick a name that others won't use by accident
- **Explain mistakes** in the options with an example that works

## Coming from Express

Express middleware takes `(req, res, next)`, so it doesn't work in Octoris. Most of it is short enough to rewrite:

| In Express | In Octoris |
|---|---|
| Call `next()` | Return `handler(request)` |
| Set `req.user` | Give the handler `{ ...request, user }` |
| Call `res.status(401).json(data)` | Return `json(401, data)` |
| Call `res.set(name, value)` | Return `withHeaders({ [name]: value }, response)` |
| Call `next(error)` | Throw the error |
