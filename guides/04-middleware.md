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

On a list of routes, with `wrap`:

```js
const app = router([
  GET('/', home),
  wrap(requireUser, [
    GET('/account', account),
    group('/posts', postRoutes)
  ])
])
```

Everything inside of `wrap` gets the middleware, also the routes in a group. The home page is not in there, so anyone can open it.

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
POST('/photos', requireUser(withUpload({}, savePhoto)))
```

### Composing them

All that wrapping gets hard to read fast. `compose` turns several middleware into one, and they run in the order you write them:

```js
const withPost = compose(withLogging, requireUser, withBody({}))

POST('/posts', withPost(createPost))
```

What you get back is normal middleware, so you can use it in `wrap`, around your whole app, or in another `compose`.

## Leaving out a route

Sometimes you want middleware on everything except one route. Put that route next to `wrap` instead of inside of it:

```js
const app = router([
  GET('/reports/:id', getReport), // never logged
  wrap(withLogging, [
    GET('/', home),
    group('/users', userRoutes)
  ])
])
```

You can see what is covered by just looking at your routes.

> [!NOTE]
> `wrap` only covers your routes, so a 404 for a path that doesn't exist isn't logged here. Give `router` a [`notFound`](02-routes.md#when-nothing-matches) with the same middleware when you want to see those too, like `{ notFound: withLogging(page) }`

## Letting other websites in

Browsers don't let a website read answers from another one, unless that one allows it. When your API and your website are on different domains, use `withCors` to allow it:

```js
import { listen, withCors } from 'octoris'

listen({ port: 3000 }, withCors({ origin: 'https://example.com' }, app))
```

Put it around your whole app. Before some requests, a browser asks for permission with an `OPTIONS` request. There is no route for that, so `withCors` answers it.

| Option | What it does |
|---|---|
| `origin` | Who is allowed, one website or a list of them. `'*'` is every website |
| `credentials` | Set this to `true` to allow cookies. This doesn't work together with `'*'` |
| `expose` | A list of headers that scripts can read, like `['x-total']` |
| `maxAge` | How many seconds a browser remembers the permission, so it doesn't have to ask every time |

For cookies, the website has to ask for them too, with `fetch(url, { credentials: 'include' })`. If it's on a different site, and not just another subdomain, your cookie also needs `sameSite: 'none'`.

> [!WARNING]
> `withCors` tells browsers who can read your answers, it doesn't stop anyone from sending requests. Check who the user is in your app, like with `requireUser`

When a handler throws, the 500 comes from `onError`, which is outside of `withCors`. The browser then only says that the request was blocked. To let the website see the 500, use it there too:

```js
const cors = withCors({ origin: 'https://example.com' })

listen({
  port: 3000,
  onError: (error, request) => {
    console.error(error)

    return cors(() => json(500, { error: 'Something went wrong' }))(request)
  }
}, cors(app))
```

### Only for a part of your app

Sometimes only your API is for other websites, and your pages aren't. Then pick by the path:

```js
function withApiCors (handler) {
  const withSite = withCors({ origin: 'https://example.com' }, handler)

  return request => request.path.startsWith('/api/') ? withSite(request) : handler(request)
}

listen({ port: 3000 }, withApiCors(app))
```

This still goes around your whole app, so it can answer when a browser asks for permission.

## Keeping other websites out

A form on another website can send a request to yours. When someone is logged in, that could change something in their account without them knowing. `withSameOrigin` refuses those requests:

```js
import { listen, withSameOrigin } from 'octoris'

listen({ port: 3000 }, withSameOrigin({}, app))
```

- Everyone can still read, so links to your website keep working. This is why a `GET` should never change anything
- When something like a `POST` or `DELETE` comes from another website, your handler doesn't run and the answer is a 403
- Programs like `curl` aren't refused, since we only need to worry about the browser where the cookie lives

This doesn't replace checking who the user is. A stranger with `curl` has no cookie, so `requireUser` is what stops them.

If you use cookies to log in, you want this one. `withCookie` already keeps most of these requests from having the cookie, and this also stops the ones that are left, like those from another subdomain.

Do you use `withCors` because another website needs to change something? Then allow it here too:

```js
const site = 'https://example.com'
const withSite = compose(withCors({ origin: site }), withSameOrigin({ allow: site }))

listen({ port: 3000 }, withSite(app))
```

## Security headers

A few headers tell browsers to be more careful with your pages. The right ones depend on your app, so Octoris doesn't pick them for you. This is a good start:

```js
const policy = [
  "default-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ')

function withSecurity (handler) {
  return async request => withHeaders({
    'content-security-policy': policy,
    'referrer-policy': 'same-origin',
    'x-content-type-options': 'nosniff'
  }, await handler(request))
}
```

| Header | What it does |
|---|---|
| `content-security-policy` | Only loads scripts, styles and images from your own website, and doesn't let others show your pages inside of theirs |
| `referrer-policy` | Doesn't tell other websites which page someone came from |
| `x-content-type-options` | Stops browsers from guessing what kind of file something is |

> [!IMPORTANT]
> This policy also blocks scripts and styles that are written inside of your html, so put those in their own files. When something on your page doesn't load anymore, the console of your browser tells you what was blocked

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
