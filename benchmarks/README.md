# Benchmarks

Compares Octoris with plain Node.js and [Fastify](https://fastify.dev). This folder has its own dependencies, and is not part of the published package.

## Running them

```sh
cd benchmarks
npm install
npm run requests
npm run router
```

`npm run requests` takes about a minute. Run just one case with a part of its title, like `npm run requests -- post`.

They always use the code in `lib`, so you can switch branches and run them again to compare. Close other programs first, and don't run two benchmarks at the same time.

## What they measure

### requests

Sends real requests to the same small app written for each server. Every server has to give the same answers before anything is measured.

- **requests/second** depends on the tool sending the requests as well, so differences look smaller than they are
- **cpu per request** is the time the server itself spent working, which makes it the better number to compare. Lower is better
- **lowest - highest** is the cpu per request across all rounds. When two servers overlap, treat them as equal

Plain Node.js does as little as possible, without a router or error handling. It shows how much time is spent before a framework does anything.

### router

Looks up paths without a server, compared with [find-my-way](https://github.com/delvedor/find-my-way), the router Fastify uses. The numbers are in nanoseconds, so 100 of them is 0.1 µs in the table above.

## Adding one

- A new server goes in `servers/`, exports a `start` function that gives back its port, and is added to `names` in `requests.js`
- A new kind of request is added to `cases` in `requests.js`, and to every server
