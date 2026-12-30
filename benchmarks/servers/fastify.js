import Fastify from 'fastify'

const app = Fastify()

app.get('/', async () => 'Hello')
app.get('/users/:id', async request => ({ id: request.params.id }))
app.post('/users', async (request, reply) => {
  reply.code(201)

  return request.body
})

export async function start () {
  await app.listen({ port: 0, host: '127.0.0.1' })

  return app.server.address().port
}
