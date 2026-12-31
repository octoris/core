# Static files

`serveStatic` gives you a handler that sends files from a folder. 

For example, you could use it on a route that ends in `*`:

```js
import { GET, router, serveStatic } from 'octoris'

const app = router([
  GET('/files/*', serveStatic({ root: 'public' }))
])
```

Say your `public` folder looks like this:

```text
public
├── index.html
├── cat.png
└── docs
    └── index.html
```

This is what your users can open:

| Path | File |
|---|---|
| `/files/cat.png` | `public/cat.png` |
| `/files/` | `public/index.html` |
| `/files/docs/` | `public/docs/index.html` |
| `/files/dog.png` | A 404, there is no such file |

A folder without an `index.html` is a 404 too, Octoris never shows a list of what's inside.

## Options

| Name | What it does | Default |
|---|---|---|
| `root` | The folder to serve | Required - there is no default |
| `maxAge` | How many seconds browsers can use a file without checking for a new one | `0` |
| `dotfiles` | Set to `true` to serve files that start with a dot, like `.well-known` | `false` |

A relative `root` starts from the folder you run `node` in. To start from the folder your code is in, use this:

```js
import path from 'node:path'

serveStatic({ root: path.join(import.meta.dirname, 'public') })
```

If the folder doesn't exist, you get an error as soon as your app starts.

## Serving a whole website

Put it on `/*` to serve files from the root of your site. Your other routes still work, because [exact paths always win](02-routes.md#which-route-wins):

```js
const app = router([
  GET('/api/users', listUsers),
  GET('/*', serveStatic({ root: 'public' }))
])
```

Here `/` gives you `public/index.html`, and `/api/users` still goes to `listUsers`.

## Caching

By default a browser asks if a file has changed every time it needs one. When it hasn't, Octoris answers with a 304 and doesn't send the file again.

Many tools build out files with hashes, like `app.3f9a1c.js`, which means its always a new file so you can set something up like:

```js
const oneYear = 31_536_000

const app = router([
  GET('/assets/*', serveStatic({ root: 'dist/assets', maxAge: oneYear })),
  GET('/*', serveStatic({ root: 'dist' }))
])
```

> [!WARNING]
> Only do this when the names change too. Otherwise your users are stuck with the old file for a year!

## Private files

The handler works with any [middleware](04-middleware.md), so you can check the user first:

```js
function withPrivateCache (handler) {
  return async request => {
    const response = await handler(request)

    return withHeaders({ 'cache-control': 'private, no-cache' }, response)
  }
}

GET('/invoices/*', requireUser(withPrivateCache(serveStatic({ root: 'invoices' }))))
```

`withPrivateCache` is there because files are marked as `public` by default. That allows a proxy or CDN between you and your users to keep a copy, which you don't want for an invoice.

> [!IMPORTANT]
> This lets every user that is logged in open every invoice. If they should only see their own, check that in your middleware as well.

## Single page apps

Tools like React and Vue often handle paths in the browser, so `/settings` has to give you `index.html` even though there is no such file. `serveStatic` is a normal handler, so you can call it a second time:

```js
function serveApp (options) {
  const files = serveStatic(options)

  return async request => {
    const response = await files(request)

    return response.status === 404
      ? files({ ...request, path: '/', params: { '*': '' } })
      : response
  }
}

const app = router([
  GET('/api/users', listUsers),
  GET('/*', serveApp({ root: 'dist' }))
])
```

## What you get for free

- **Nobody gets out of the folder.** Paths with `..` in them get a 404, and so do links to files somewhere else
- **Hidden files stay hidden**
- **Partial downloads**, so people can skip around in a video or continue a download
- **Content types** for common files. Anything else is sent as a download

## What it doesn't do

- **Compression.** Files are sent as they are. If you need them to be smaller, a proxy or CDN in front of your app can do that
- **Checking files from users.** An HTML or SVG file can have scripts in it, and those run as if they are part of your site. When you serve uploads, make browsers download them instead:

```js
function asDownload (handler) {
  return async request => {
    const response = await handler(request)

    return withHeaders({ 'content-disposition': 'attachment' }, response)
  }
}

GET('/uploads/*', asDownload(serveStatic({ root: 'uploads' })))
```
