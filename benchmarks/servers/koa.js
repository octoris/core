import { once } from 'node:events'
import { bodyParser } from '@koa/bodyparser'
import Router from '@koa/router'
import Koa from 'koa'

const app = new Koa()
const router = new Router()

router.get('/', ctx => {
  ctx.body = 'Hello'
})
router.get('/users/:id', ctx => {
  ctx.body = { id: ctx.params.id }
})
router.post('/users', bodyParser(), ctx => {
  ctx.status = 201
  ctx.body = ctx.request.body
})
app.use(router.routes())

export async function start () {
  const server = app.listen(0, '127.0.0.1')

  await once(server, 'listening')

  return server.address().port
}
