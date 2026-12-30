import Hapi from '@hapi/hapi'

const server = Hapi.server({ port: 0, host: '127.0.0.1' })

server.route([
  { method: 'GET', path: '/', handler: () => 'Hello' },
  { method: 'GET', path: '/users/{id}', handler: request => ({ id: request.params.id }) },
  { method: 'POST', path: '/users', handler: (request, h) => h.response(request.payload).code(201) }
])

export async function start () {
  await server.start()

  return server.info.port
}
