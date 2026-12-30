import { GET, json, router, send } from '../../../lib/index.js'

function home () {
  return send(200, 'Hello Home!')
}

function about ({ params }) {
  return json(200, { about: params.name })
}

function notFound ({ path }) {
  return json(404, { error: `Uh oh! Couldn't find ${path}` })
}

export default router([
  GET('/', home),
  GET('/about/:name', about),
  GET('/*', notFound)
])
