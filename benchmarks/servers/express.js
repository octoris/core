import { once } from 'node:events'
import express from 'express'

const app = express()

app.get('/', (req, res) => {
  res.send('Hello')
})
app.get('/users/:id', (req, res) => {
  res.json({ id: req.params.id })
})
app.post('/users', express.json(), (req, res) => {
  res.status(201).json(req.body)
})

export async function start () {
  const server = app.listen(0, '127.0.0.1')

  await once(server, 'listening')

  return server.address().port
}
