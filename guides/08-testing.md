# Testing

Requests and responses are plain objects, and an app is a function that turns one into the other. So testing your app is calling a function and looking at what comes back.

You don't need a server or any extra packages for this, the test runner that comes with Node.js will do.

## Testing your app

Export your app from its own file, without starting a server in there:

```js
// app.js
import { GET, json, router } from 'octoris'

function getUser ({ params }) {
  return json(200, { id: params.id })
}

export const app = router([
  GET('/users/:id', getUser)
])
```

Then call it with a request:

```js
// app.spec.js
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { json } from 'octoris'
import { app } from './app.js'

test('gets a user', async () => {
  const response = await app({ method: 'GET', path: '/users/1' })

  assert.deepEqual(response, json(200, { id: '1' }))
})
```

Run every test in your project:

```sh
node --test
```

You can write the response you expect with `json` or `send`, just like in your handler. This checks the status, the headers and the body all at once.

To only look at some of it, read it from the response. The body of `json` is a string, so parse it first:

```js
assert.equal(response.status, 200)
assert.equal(JSON.parse(response.body).id, '1')
```

## Sending more than a path

Your app only needs a `method` and a `path`. Add anything else that your handler uses:

```js
await app({
  method: 'POST',
  path: '/users',
  body: { name: 'jim' },
  headers: { authorization: 'secret' }
})
```

- **`body`** goes straight to your handler, `withBody` leaves it alone in a test. Give it the parsed value, not a string of JSON
- **`files`** works the same for `withUpload`, like `{ photo: [new File(['abc'], 'cat.png')] }`
- **`query`** is an object, like `{ page: '2' }`. Don't put it in the `path`
- **`headers`** need their names in lower case

A real request always has a `query` and `headers`, even when they are empty. In a test they are `undefined` until you add them, so a small helper can save you some typing:

```js
function makeRequest (method, path, rest) {
  return { method, path, query: {}, headers: {}, ...rest }
}

await app(makeRequest('GET', '/users', { query: { page: '2' } }))
```

## Testing a login

A login gives you a cookie, and a browser sends it along with every request after that

To set that up in a test you can:

```js
async function logIn (app) {
  const body = { name: 'jim', password: 'correct horse' }
  const { headers } = await app({ method: 'POST', path: '/login', body })

  // Only the first part is for the server, the rest are options for the browser
  return headers['set-cookie'].map(cookie => cookie.split(';')[0]).join('; ')
}

test('shows your account', async () => {
  const cookie = await logIn(app)
  const response = await app({ method: 'GET', path: '/account', headers: { cookie } })

  assert.equal(response.status, 200)
})
```

The [notes example](https://github.com/octoris/core/blob/main/examples/notes/tests/browser.js) goes one step further, with a small browser for tests that remembers its cookies.

## Testing one handler

A handler is a function too, so you don't always need the whole app. Call it with only the things it uses:

```js
test('gets a user', () => {
  assert.deepEqual(getUser({ params: { id: '1' } }), json(200, { id: '1' }))
})
```

[Middleware](05-writing-middleware.md#testing-it) works the same way, wrap a small handler and call the result.

## Testing without a database

When a handler uses a database directly, your tests need one as well. Give it what it needs instead, by making your app in a function:

```js
// app.js
export function makeApp ({ findUser }) {
  async function getUser ({ params }) {
    const user = await findUser(params.id)

    return user ? json(200, user) : json(404, { error: 'There is no user with that id' })
  }

  return router([
    GET('/users/:id', getUser)
  ])
}
```

Your server gives it the real one, and a test gives it something simple:

```js
test('answers with a 404 when there is no user', async () => {
  const app = makeApp({ findUser: async () => undefined })
  const response = await app({ method: 'GET', path: '/users/1' })

  assert.equal(response.status, 404)
})
```

There is nothing to mock or clean up, it's only a function getting another function.

If you also want to know how it was called, you can use `mock.fn()` from `node:test` here. `vi.fn()` from Vitest or `jest.fn()` from Jest work as well.

## Testing errors

The 500 for your users is made by `listen`, but in a test with no server you get the error itself:

```js
test('fails when the database is gone', async () => {
  const app = makeApp({
    findUser: async () => { throw new Error('The database is gone') }
  })

  await assert.rejects(app({ method: 'GET', path: '/users/1' }), /database is gone/)
})
```

This also helps when a test fails by accident, because you see what went wrong right away instead of a plain 500.

## Testing streams

Files from `serveStatic` and other streams don't have their content in `body` yet. Read it first:

```js
import { text } from 'node:stream/consumers'

test('sends the page', async () => {
  const response = await app({ method: 'GET', path: '/files/index.html' })

  assert.match(await text(response.body), /Hello!/)
})
```

## Testing with a real server

Most of the time you won't need one, but some things only happen in a real server. For example reading a body with `withBody`, or the response from `onError`.

Use port `0` to get any port that is free, and close the server when the test is done:

```js
import { listen } from 'octoris'

test('does not accept broken json', async t => {
  const { url, close } = await listen({ port: 0 }, app)

  t.after(() => close())

  const response = await fetch(`${url}/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{ "name": '
  })

  assert.equal(response.status, 400)
})
```
