/**
 * The shapes of the data in Octoris, for editors and TypeScript. Nothing in here runs.
 */

/**
 * @typedef {import('node:http').IncomingMessage} IncomingMessage
 * @typedef {import('node:http').ServerResponse} ServerResponse
 * @typedef {string | Uint8Array | import('node:stream').Readable} Body
 */

/**
 * Html that is safe to use as it is, made by html or unsafeHtml
 * @typedef {object} Html
 * @property {string} html The html as text
 * @property {() => string} toString Gives back the html as text
 */

/**
 * What can be shown in html, nothing is shown for true, false, null and undefined
 * @typedef {string | number | bigint | boolean | null | undefined | Date | URL | Html | { readonly length: number, readonly [index: number]: HtmlValue }} HtmlValue
 */

/**
 * The names of the params in a path, '/users/:id' has 'id'
 * @template {string} Path
 * @typedef {Path extends `${infer First}/${infer Rest}`
 *   ? ParamNames<First> | ParamNames<Rest>
 *   : Path extends `:${infer Name}` ? Name : Path extends '*' ? '*' : never} ParamNames
 */

/**
 * The params of a path. Any other name can be there too, because a group can add its own
 * @template {string} Path
 * @typedef {{ [Name in ParamNames<Path>]: string } & { [name: string]: string | undefined }} Params
 */

/**
 * What a handler gets, give it a path to know the params: OctorisRequest<'/users/:id'>
 * @template {string} [Path=string]
 * @typedef {object} OctorisRequest
 * @property {string} method The http method
 * @property {string} path The path, without the query string
 * @property {Params<Path>} params The params from the path, url decoded
 * @property {import('node:querystring').ParsedUrlQuery} query The parsed query string
 * @property {import('node:http').IncomingHttpHeaders} headers The headers, names are in lower case
 * @property {IncomingMessage} raw The request from Node.js
 * @property {any} [body] The parsed body, only there when using withBody
 * @property {Buffer} [bytes] The body as it was sent, only there when using withBody with keepBytes
 */

/**
 * @typedef {object} CookieOptions
 * @property {string} name The name
 * @property {string} [value] The value, it is encoded for you
 * @property {number} [maxAge] How many seconds it lasts, without it the cookie goes away when the browser closes
 * @property {string} [path] The part of your website that gets it, this is / by default
 * @property {string} [domain] Set this to share it with subdomains
 * @property {boolean} [httpOnly] Hides it from scripts on the page, this is true by default
 * @property {boolean} [secure] Only sends it over https, this is true by default
 * @property {'strict' | 'lax' | 'none'} [sameSite] If requests from other websites have it, this is lax by default
 */

/**
 * @typedef {CookieOptions & { value: string }} NewCookie
 */

/**
 * What a handler returns, made by helpers like send and json or by hand
 * @typedef {object} OctorisResponse
 * @property {number} status The status code
 * @property {import('node:http').OutgoingHttpHeaders} [headers] The headers
 * @property {Body} [body] The data to send
 * @property {string} [reason] Why Octoris refused the request, only there when the answer is not from a handler
 */

/**
 * @template [Req=OctorisRequest]
 * @typedef {(request: Req) => OctorisResponse | Promise<OctorisResponse>} Handler
 */

/**
 * Takes a handler and gives back a new one. When it adds something to the request, say what:
 * Middleware<{ user: User }>
 * @template [Added=unknown]
 * @typedef {<Req = OctorisRequest>(handler: Handler<Req & Added>) => Handler<Req>} Middleware
 */

/**
 * @typedef {(handler: any) => Handler<any>} AnyMiddleware
 */

/**
 * What middleware adds to the request
 * @template Item
 * @typedef {Item extends (handler: infer Inner) => any
 *   ? Inner extends (request: infer Req) => any ? Omit<Req, keyof OctorisRequest> : unknown
 *   : unknown} AddedBy
 */

/**
 * What a list of middleware adds to the request
 * @template List
 * @typedef {List extends readonly [infer First, ...infer Rest] ? AddedBy<First> & AddedByAll<Rest> : unknown} AddedByAll
 */

/**
 * @typedef {object} Route
 * @property {string} method The http method
 * @property {string} path The path to match
 * @property {Handler<any>} handler The handler to run
 */

/**
 * A list of routes, with other lists in it when using groups
 * @typedef {ReadonlyArray<Route | RouteList>} RouteList
 */

/**
 * Makes a route, the handler knows the params from the path. The second one is for handlers that
 * need something extra on the request, like a user added by middleware
 * @typedef {{
 *   <const Path extends string>(path: Path, handler: Handler<OctorisRequest<Path>>): Route,
 *   <const Path extends string, Extra>(path: Path, handler: Handler<OctorisRequest<Path> & Extra>): Route
 * }} RouteHelper
 */

/**
 * @typedef {object} RouterOptions
 * @property {Handler} [notFound] Answers requests no route has a path for, a plain 404 by default
 */

/**
 * The smallest request an app can be called with, handy in tests
 * @typedef {Partial<OctorisRequest> & { method: string, path: string, [extra: string]: any }} AppRequest
 */

/**
 * A handler for a whole app
 * @typedef {(request: AppRequest) => Promise<OctorisResponse>} App
 */

/**
 * @typedef {(error: any, request: OctorisRequest) => OctorisResponse | Promise<OctorisResponse>} OnError
 */

/**
 * @typedef {object} BodyOptions
 * @property {number} [limit] The largest body to accept in bytes, 1 MB by default
 * @property {boolean} [keepBytes] Also add the bytes as they were sent to the request, false by default
 */

/**
 * @typedef {object} UploadOptions
 * @property {number} [limit] The largest form to accept in bytes, with all of its files together, 10 MB by default
 */

/**
 * What withUpload adds to the request, next to the fields in `body`
 * @typedef {object} Uploaded
 * @property {{ [name: string]: import('node:buffer').File[] | undefined }} files The files for every name in the form
 */

/**
 * @typedef {object} CorsOptions
 * @property {string | string[]} origin The websites that can use your app, like https://example.com, or * for every website
 * @property {boolean} [credentials] Let those websites send and get cookies, false by default
 * @property {string[]} [expose] Names of headers that scripts on those websites can read
 * @property {number} [maxAge] How many seconds browsers can remember the answer when they ask for permission
 */

/**
 * @typedef {object} SameOriginOptions
 * @property {string | string[]} [allow] Other websites that you trust, like https://example.com
 */

/**
 * @typedef {object} StaticOptions
 * @property {string} root The folder to serve, nothing outside of it can be reached
 * @property {number} [maxAge] How many seconds browsers can use a file without checking for a new one, 0 by default
 * @property {boolean} [dotfiles] Serve files and folders that start with a dot, false by default
 */

/**
 * @typedef {import('node:net').ListenOptions & { onError?: OnError }} ServerOptions
 */

/**
 * A server that is running
 * @typedef {object} Running
 * @property {string} url Where the server can be reached
 * @property {import('node:http').Server} server The server from Node.js
 * @property {(options?: { timeout?: number }) => Promise<void>} close Lets running requests finish, then stops the server
 */

export {}
