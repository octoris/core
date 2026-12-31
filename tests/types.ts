// Checked by npm run test:types and never run. A line under @ts-expect-error has to be a type error.
import http from 'node:http'
import { writeFile } from 'node:fs/promises'
import { GET, POST, compose, group, html, json, listen, parseCookies, pickText, redirect, router, send, serveStatic, toListener, unsafeHtml, withBody, withCookie, withCors, withHeaders, withSameOrigin, withUpload, withoutCookie, wrap } from 'octoris'
import type { Handler, Middleware, OctorisRequest, OctorisResponse, Route } from 'octoris'

type User = { name: string }

// Params come from the path
GET('/users/:id/posts/:post', ({ params }) => {
  const both: string = params.id + params.post

  // @ts-expect-error a param that is not in the path can be missing
  params.other.length

  return json(200, both)
})
GET('/files/*', ({ params }) => send(200, params['*'].toUpperCase()))
GET('/', async ({ query, headers, raw }) => json(200, [query.page, headers.host, raw.url]))

// withBody keeps the params, with and without a handler
const smallBody = withBody({ limit: 10 })
POST('/users/:id', withBody({}, ({ params, body }) => json(201, [params.id.length, body.name])))
POST('/users/:id', smallBody(({ params }) => json(201, params.id.length)))

// Handlers can be made on their own
function getUser ({ params }: OctorisRequest<'/users/:id'>): OctorisResponse {
  return json(200, params.id.length)
}
const list: Route = GET('/users/:id', getUser)

// Middleware can add to the request
function withUser (handler: Handler<OctorisRequest & { user: User }>): Handler {
  return request => handler({ ...request, user: { name: 'jim' } })
}

function withLogging (handler: Handler): Handler {
  return async request => {
    const response = await handler(request)

    console.log(request.method, response.status)

    return withHeaders({ 'x-a': 'b' }, response)
  }
}

GET('/me', withUser(({ user }) => json(200, user.name)))
GET('/users/:id', ({ params, user }: OctorisRequest<'/users/:id'> & { user: User }) => json(200, params.id + user.name))

// Composed middleware knows what each one adds, and keeps the params
const requireUser: Middleware<{ user: User }> = handler => request => handler({ ...request, user: { name: 'jim' } })
function withId<Req extends OctorisRequest> (handler: Handler<Req & { id: number }>): Handler<Req> {
  return request => handler({ ...request, id: 1 })
}
const withAll = compose(withLogging, requireUser, withBody({}), withId)
POST('/users/:name', withAll(({ params, user, id, body }) => json(200, [params.name.length, user.name, id.toFixed(), body])))
POST('/users/:name', compose(withAll, withLogging)(({ user }) => json(200, user.name)))
// @ts-expect-error users have no age
GET('/', withAll(({ user }) => json(200, user.age)))
// @ts-expect-error a list has to be spread
compose([withLogging])
const wrapped: Route[] = wrap(withAll, [GET('/', () => send(200, 'a')), group('/b', [])])
wrap(withLogging)(wrapped)
// @ts-expect-error the middleware comes first
wrap(wrapped, withLogging)

// Groups can be nested or spread
const app = router([
  list,
  group('/a', [GET('/', () => send(200, 'a')), group('/b', [list])]),
  ...group('/c', [list]),
  GET('/public/*', serveStatic({ root: 'public', maxAge: 60 }))
])

// Apps can be called, wrapped and started
const status: Promise<number> = app({ method: 'GET', path: '/', user: 'jim' }).then(res => res.status)
const running = await listen({ port: 3000, onError: (error, { path }) => send(500, path + error.message) }, withUser(withLogging(app)))
await running.close({ timeout: 10 })
running.url.toUpperCase()
running.server.address()
http.createServer(toListener(app))
status.finally(() => {})

// Helpers are curried
const ok: OctorisResponse = send(200)('Hello')
json(200)({ a: 1 })
redirect(302)('/login')
withHeaders({ a: ['b', 'c'] })(ok)
send(200, new Uint8Array())
GET('/by-hand', () => ({ status: 204 }))

// @ts-expect-error a handler has to return a response
GET('/', () => {})
// @ts-expect-error a handler is needed
GET('/')
// @ts-expect-error the handler was already called
GET('/', send(200, 'a'))
// @ts-expect-error send is missing its body
GET('/', () => send(200))
// @ts-expect-error objects go through json
send(200, { a: 1 })
// @ts-expect-error the status comes first
send('a', 200)
// @ts-expect-error an await is missing
withHeaders({ a: 'b' }, Promise.resolve(ok))
// @ts-expect-error the limit is a number
withBody({ limit: '1mb' })
// @ts-expect-error options come first
withBody(getUser)
// @ts-expect-error a root is needed
serveStatic({})
// @ts-expect-error router takes a list
router(list)
// @ts-expect-error an app is needed
listen({ port: 3000 })
// @ts-expect-error the response from fetch is a different one
GET('/', () => fetch('http://localhost'))
router([list], { notFound: withLogging(({ path }) => json(404, path)) })
// @ts-expect-error notFound has to be a handler
router([list], { notFound: send(404, '') })

send(200, html`<ul>${['a', 1].map(item => html`<li>${item}</li>`)}</ul>${unsafeHtml('<b>')}${null}${new Date()}`).status.toFixed()
// @ts-expect-error an await is missing
html`${Promise.resolve('a')}`
// @ts-expect-error objects can not be shown
html`${{ a: 1 }}`

// Cookies
const theme: string = parseCookies({ headers: {} }).theme ?? 'light'
withCookie({ name: 'theme', value: theme, sameSite: 'strict' })(json(200, 1)).status.toFixed()
withoutCookie({ name: 'theme' }, json(200, 1)).status.toFixed()
// @ts-expect-error a value is missing
withCookie({ name: 'theme' }, json(200, 1))
// @ts-expect-error a cookie does not have this option
withCookie({ name: 'theme', value: 'dark', expires: new Date() }, json(200, 1))

// Cors
listen({ port: 0 }, withCors({ origin: ['https://a.example'], credentials: true }, router([])))
compose(withCors({ origin: '*' }), withBody({}))(getUser)
// @ts-expect-error an origin is missing
withCors({}, router([]))

// The bytes are missing for multipart requests
withBody({ keepBytes: true }, ({ bytes }) => json(200, bytes?.length))
// @ts-expect-error true or false
withBody({ keepBytes: 'yes' })

// Picking text gives a string for every name
const picked = pickText(['title', 'text'], {})
picked.title.trim() + pickText(['q'])(null).q.trim()
// @ts-expect-error this field was not picked
picked.other

// Same origin
listen({ port: 0 }, compose(withSameOrigin({}), withSameOrigin({ allow: ['https://a.example'] }))(router([])))
withSameOrigin({}, getUser)
// @ts-expect-error there is no such option
withSameOrigin({ origin: 'https://a.example' }, getUser)

// withUpload adds files and keeps the params, on its own and with other middleware
POST('/users/:id/photo', withUpload({}, async ({ params, body, files }) => {
  const [photo] = files.photo ?? []

  if (photo) {
    await writeFile(params.id, photo.stream())
  }

  return json(201, [params.id.length, body.name, photo?.name.length])
}))
POST('/photos', compose(requireUser, withUpload({ limit: 10 }))(({ user, files }) => json(200, [user.name, files.photo?.length])))
// @ts-expect-error a user can leave out a file
withUpload({}, ({ files }) => json(200, files.photo.length))
// @ts-expect-error the limit is a number
withUpload({ limit: '1mb' })
