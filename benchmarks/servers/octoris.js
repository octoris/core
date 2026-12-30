import { GET, POST, json, listen, router, send, withBody } from '../../lib/index.js'

const app = router([
  GET('/', () => send(200, 'Hello')),
  GET('/users/:id', ({ params }) => json(200, { id: params.id })),
  POST('/users', withBody({}, ({ body }) => json(201, body)))
])

export async function start () {
  const { server } = await listen({ port: 0, host: '127.0.0.1' }, app)

  return server.address().port
}
