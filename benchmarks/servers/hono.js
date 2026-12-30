import { serve } from '@hono/node-server'
import { Hono } from 'hono'

const app = new Hono()

app.get('/', c => c.text('Hello'))
app.get('/users/:id', c => c.json({ id: c.req.param('id') }))
app.post('/users', async c => c.json(await c.req.json(), 201))

export function start () {
  return new Promise(resolve => {
    serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, ({ port }) => resolve(port))
  })
}
