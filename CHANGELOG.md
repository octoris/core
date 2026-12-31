# Changelog

All notable changes to this project will be documented in this file.

## Unreleased

### Fixed

- When a body is too large, the 413 now also reaches users that are still sending it. Some browsers showed a network error instead
- Uploads that never end are now stopped on every route, also when nothing reads them, like for a 404

## v0.6.0

File uploads are built in now! Nothing in your app has to change when you come from 0.5.

### Security

- `@octoris/multipart` can be stopped by a broken upload, and doesn't check the size of a whole file. It is deprecated, please use the built in `withUpload` instead

### New

- `withUpload` reads forms with files, still without any dependencies. It has a [limit for the whole form](https://octoris.dusty.codes/requests-and-responses.html#file-uploads), which is 10 MB by default
- A guide on [writing middleware](https://octoris.dusty.codes/writing-middleware.html), with how to remember things between requests and how to share it on npm
- The guide shows how to save [large files](https://octoris.dusty.codes/requests-and-responses.html#large-files) without keeping them in memory

## v0.5.0

Octoris is back, and it's a whole new version! Routes, requests and responses are plain data now, and everything else is a function.

**Almost everything changed, so an app made for 0.4 is most likely broken.** The [migration guide](https://octoris.dusty.codes/migrating-from-0.4.html) shows what to use instead.

### Security

- `@octoris/static` lets anyone read files outside of the public folder. Please use the built in `serveStatic` instead

### Breaking

- Needs Node.js 24 or newer
- Octoris is an ES module, `require('octoris')` still works
- Routes are made with functions like `GET('/users/:id', getUser)`, and put together with `router` and `group`
- Handlers get a `request` and return a response, there is no `ctx` anymore
- Middleware takes a handler and gives back a new one
- `json` turns data into a string for you, and `redirect` takes a status first
- `listen` gives back an object with `url`, `server` and `close`
- Removed `utils`, `debug` and the built in logger

### New

- No dependencies at all
- `withBody` reads JSON, forms and text, and can keep the bytes to check the signature of a webhook
- `pickText` reads fields as text, whatever a user sends
- `serveStatic` serves files, with caching and partial downloads
- `html` makes pages, and escapes every value in them
- `parseCookies`, `withCookie` and `withoutCookie`, with safe options by default
- `withCors` lets other websites use your app, and `withSameOrigin` keeps them from changing anything
- `compose` and `wrap` to use middleware on more than one route
- `notFound` and `onError` to make your own answers, and a `reason` on the ones from Octoris
- `close` stops the server without cutting anyone off
- Errors explain what went wrong and how to fix it, and have a code to search for
- TypeScript types, that know the params from your path
- A new [documentation site](https://octoris.dusty.codes) with guides, and a complete [example app](https://github.com/octoris/core/tree/main/examples/notes)

### Fixed

- Routes that share the start of a path don't replace each other anymore
- An unknown path gets a 404, and a wrong method a 405, instead of a 500
- Text with characters like `é` or `🎉` isn't cut off anymore
- `listen` rejects when the port is already taken, instead of stopping your app

### [0.4.4](https://github.com/dhershman1/octoris/compare/v0.4.3...v0.4.4) (2020-04-06)

* Fixed security vulnerabilities in dev deps

### [0.4.3](https://github.com/dhershman1/octoris/compare/v0.4.0...v0.4.3) (2020-01-29)


### Features

* **commitizen:** converting to the commitizen tool ([a5492c5](https://github.com/dhershman1/octoris/commit/a5492c5c16533e3d77ebbc48aa0b4180d6e72846))

## v0.4.2

### New

- Added multipart to middleware list
- Removed warning from README as Octoris is now on a stable release cycle (not 1.0 yet however)
- Removed unused internals

## v0.4.1

### New

- Documentation site is up on gitbooks, fixed all links to point there
- `debug` is now part of the main root API
    - Documentation to follow shortly

## v0.4.0

### New

- Added the ability to set a file path to have logs from the logger written

### Improved

- Fixed the handleRoute promise chain so properly works as a chain instead of nesting
- Improved how the logger functionality is working
- npm ignore blocks unneeded files from getting packed into the npm package

## v0.3.1

### New

- Added new badges to the README
- You can now have catch alls at different layers of routing, instead of only being used at the root level

### Fixed

- You can now send a `pino` options object to the logger option and it will register accordingly

### Improved

- Lots of unit test additions and improvements

## v0.3.0

### New

- You can now apply fixed routes by either using the `fixed` function or just a `string`

### Improved

- Middleware doesn't need to return a promise anymore for non async actions
- Routes that aren't using async tools (such as fs) can just return a `response` method
- Updated Kyanite to v1.1.0


## v0.2.0

### BREAKING

- Removed built in static middleware, you can now get this middleware from @octoris/static

## v0.1.1

- Readme patch

## v0.1.0

- Initial Release
