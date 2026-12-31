# Middleware

Middleware is a function that takes a handler and returns a new one. That's all there is to it, there is nothing to register and no `next` to call:

```js
function withLogging (handler) {
  return async request => {
    const response = await handler(request)

    console.log(request.method, request.path, response.status)

    return response
  }
}
```

Use it by wrapping a handler:

```js
GET('/', withLogging(home))
```

Because you decide when the handler runs, you can do something before it, after it, or not run it at all.

## Changing the response

Wait for the response, and return a new one:

```js
function withoutCache (handler) {
  return async request => withHeaders({ 'cache-control': 'no-store' }, await handler(request))
}
```

Don't forget the `await`, since handlers can be async. If you do, [Octoris has your back](https://github.com/octoris/core#octoris-has-your-back).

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
After all, direct mutations can be stinky, and this keeps a handler seeing only whats given to it.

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

## Where to use it

An app is a handler too, so the same middleware works everywhere.

On one route:

```js
GET('/account', requireUser(account))
```

On a list of routes, because [routes are plain data](02-routes.md#routes-are-plain-data):

```js
function protect (route) {
  return { ...route, handler: requireUser(route.handler) }
}

const app = router([
  GET('/', home),
  group('/account', accountRoutes).map(protect)
])
```

Or on your whole app:

```js
listen({ port: 3000 }, withLogging(app))
```

When you wrap your whole app, there are two things to know:

- It runs for every request, even when there is no route for it. So `withLogging` also shows you the 404s
- `params` is still empty, because the route isn't picked yet. Wrap the route instead when you need them

## Using more than one

The one on the outside runs first, and is the last one to see the response:

```js
withLogging(requireUser(account))

// 1. withLogging gets the request
// 2. requireUser looks for the user
// 3. account makes the response
// 4. withLogging prints it
```

The order matters. For example, check the user before you read the body, so a stranger can't make you read their upload:

```js
POST('/posts', requireUser(withBody({}, createPost)))
```

If you find yourself repeating the same ones, give them a name:

```js
function withDefaults (handler) {
  return withLogging(withoutCache(handler))
}

listen({ port: 3000 }, withDefaults(app))
```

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

## Coming from Express

Express middleware takes `(req, res, next)`, so it doesn't work in Octoris. Most of it is short enough to rewrite:

| In Express | In Octoris |
|---|---|
| Call `next()` | Return `handler(request)` |
| Set `req.user` | Give the handler `{ ...request, user }` |
| Call `res.status(401).json(data)` | Return `json(401, data)` |
| Call `res.set(name, value)` | Return `withHeaders({ [name]: value }, response)` |
| Call `next(error)` | Throw the error |
