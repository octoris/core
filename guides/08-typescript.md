# TypeScript

The types come with Octoris, they help you in not only when you use TypeScript, but also plain JavaScript, because editors use them to show what a function needs while you type.

## Set up a project

Start with a project like the one in [getting started](01-getting-started.md#set-up-a-project), and name your files `.ts` instead of `.js`. Node.js can run those by itself, so all you need is something to check your types:

```sh
npm install --save-dev typescript @types/node
```

> [!IMPORTANT]
> You need `@types/node`, because Octoris uses the types from Node.js.

Create `tsconfig.json`:

```json
{
  "compilerOptions": {
    "strict": true,
    "noEmit": true,
    "module": "nodenext",
    "target": "es2024",
    "types": ["node"],
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true
  }
}
```

The last three make sure that you only write TypeScript that Node.js can run. When you import your own files, use their full name, like `./app.ts`.

Now you can start your app and check your types, without building anything:

```sh
node server.ts
npx tsc
```

Node.js doesn't check your types when it runs a file, so run `tsc` before you put something online.

## Params come from your path

Octoris reads your path, and knows which params are in it:

```ts
GET('/users/:id', ({ params }) => json(200, { id: params.id }))
```

Here `params.id` is a `string`. A param that isn't in the path, like a typo, can be `undefined`, so TypeScript stops you when you use it as a string:

```ts
GET('/users/:id', ({ params }) => send(200, params.ib))
// Error: Type 'undefined' is not assignable to type 'Body'
```

## Handlers on their own

A handler outside of a route can't see the path, so give it to `OctorisRequest`:

```ts
import { GET, json } from 'octoris'
import type { OctorisRequest, OctorisResponse } from 'octoris'

function getUser ({ params }: OctorisRequest<'/users/:id'>): OctorisResponse {
  return json(200, { id: params.id })
}

GET('/users/:id', getUser)
```

An async handler returns a `Promise<OctorisResponse>`.

### Params from a group

A route doesn't know which group it is in, so a param from the group can be `undefined`.

What you can do instead since you know what it should be, is add it to the request yourself:

```ts
type GroupParams = { params: { userId: string } }

function getPost ({ params }: OctorisRequest<'/posts/:postId'> & GroupParams) {
  return json(200, { user: params.userId, post: params.postId })
}

group('/users/:userId', [
  GET('/posts/:postId', getPost)
])
```

TypeScript trusts you on this one, so make sure that the name is the same in both places.

## Request bodies

The `body` from `withBody` is `any`, because a user can send you anything. TypeScript can't check that for you, so check it yourself with a function that tells TypeScript what it found:

```ts
type NewUser = { name: string }

function isNewUser (body: any): body is NewUser {
  return typeof body?.name === 'string'
}

POST('/users', withBody({}, ({ body }) => {
  if (!isNewUser(body)) {
    return json(400, { error: 'A user needs a name' })
  }

  return json(201, { name: body.name })
}))
```

After the check, `body` is a `NewUser`. Libraries that check data for you work well here too.

## Middleware

When your middleware doesn't add anything to the request, `Handler` is all you need:

```ts
import type { Handler } from 'octoris'

function withLogging (handler: Handler): Handler {
  return async request => {
    const response = await handler(request)

    console.log(request.method, request.path, response.status)

    return response
  }
}
```

When it does, say what the handler gets and what your middleware needs:

```ts
import type { Handler, OctorisRequest } from 'octoris'

type User = { name: string }

function requireUser<Req extends OctorisRequest> (
  handler: Handler<Req & { user: User }>
): Handler<Req> {
  return async request => {
    const user = await findUserByToken(request.headers.authorization)

    return user
      ? handler({ ...request, user })
      : json(401, { error: 'Please log in first' })
  }
}
```

`Req` is whatever request comes in, so your handler still knows the params from the path:

```ts
GET('/users/:id', requireUser(({ params, user }) => {
  return json(200, { id: params.id, name: user.name })
}))
```

A handler on its own can ask for the user as well:

```ts
function account ({ user }: OctorisRequest & { user: User }) {
  return json(200, { name: user.name })
}

GET('/account', requireUser(account))
```

`compose` keeps track of everything that is added, so your handler knows about all of it:

```ts
const withPost = compose(withLogging, requireUser, withBody({}))

POST('/users/:id/posts', withPost(({ params, user, body }) => {
  return json(201, { id: params.id, name: user.name, text: body.text })
}))
```

## All the types

| Type | What it is |
|---|---|
| `OctorisRequest<Path>` | What a handler gets |
| `OctorisResponse` | What a handler returns |
| `Handler<Req>` | A function from one to the other |
| `Middleware<Added>` | A function that wraps a handler, and what it adds to the request |
| `Route`, `RouteList` | What `GET` and `group` give you, and what `router` takes |
| `App` | What `router` gives you |
| `Body` | What you can `send`: a string, bytes or a stream |
| `OnError` | The `onError` function for `listen` |
| `Running` | What `listen` gives you, with `url`, `server` and `close` |

## In plain JavaScript

You can have your types checked without writing any TypeScript. Add `// @ts-check` to the top of a file, and use a comment where a handler is on its own:

```js
// @ts-check
import { json } from 'octoris'

/** @param {import('octoris').OctorisRequest<'/users/:id'>} request */
export function getUser ({ params }) {
  return json(200, { id: params.id })
}
```
