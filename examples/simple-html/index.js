import { listen } from '../../lib/index.js'
import app from './routes/index.js'

const { url } = await listen({ port: 3000 }, app)

console.log(`Server listening on ${url}`)
