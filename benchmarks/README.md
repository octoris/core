# Benchmarks

Compares Octoris with plain Node.js, [Fastify](https://fastify.dev), [Hono](https://hono.dev), [Koa](https://koajs.com), [Express](https://expressjs.com) and [hapi](https://hapi.dev). This folder has its own dependencies, and is not part of the published package.

![Server time per request](results/requests.svg)

## Running them

```sh
cd benchmarks
npm install
npm run all
```

That takes a bit over a minute, prints the results and draws the graphs above again. Commit the files in `results` to keep the new ones.

You can also run `npm run requests`, `npm run router` or `npm run size` by itself, `size` needs to install some packages when it runs

For a quick check, run one case with a part of its title, like `npm run requests -- post`. That does not change the graph, so every bar in it always comes from the same run.

They always use the code in `lib`, so you can switch branches and run them again to compare. Close other programs first, and don't run two benchmarks at the same time.

## What they measure

### requests

Sends real requests to the same small app written for each server. Every server has to give the same answers before anything is measured.

- **requests/second** depends on the tool sending the requests as well, so differences look smaller than they are
- **cpu per request** is the time the server itself spent working, which makes it the better number to compare. Lower is better
- **lowest - highest** is the cpu per request across all rounds. When two servers overlap, treat them as equal

Every framework runs with its default settings and its own or most common body parser. The defaults differ, Express adds an `ETag` to every response for example.

Plain Node.js does as little as possible, without a router or error handling. It shows how much time is spent before a framework does anything.

### router

Looks up paths without a server, compared with [find-my-way](https://github.com/delvedor/find-my-way), the router Fastify uses.
![Time to find a route](results/router.svg)

find-my-way is faster, but this is a very small part of a request. The difference for a route that exists is less than 0.2 µs, while the whole request takes 20 to 40 µs. Octoris uses a simpler tree, because less code is easier to check and to change.

A missing route takes longer because Octoris looks a second time, to tell a wrong method (405) apart from a wrong path (404).

### size

Installs every framework in its own empty project, and counts everything that ends up in `node_modules`. They get the same packages their server here uses, like a router and body parser for Koa.

![Installed size and number of packages](results/size.svg)

This is the size on disk, not how much code runs. Some packages come with more than their code, like documentation, builds for other platforms, or the types of Node.js in the case of the body parser for Koa.

## Adding one

- A new server goes in `servers/`, exports a `start` function that gives back its port, and is added to `names` in `requests.js`. Add what it needs to `frameworks` in `size.js` as well
- A new kind of request is added to `cases` in `requests.js`, and to every server
