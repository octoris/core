import { listen } from '../../lib/index.js'
import routes from './routes/index.js'

listen({ port: 3000 }, routes)
  .then(addr => console.log(`Server Listening on http://${addr}`))
  .catch(console.error)
