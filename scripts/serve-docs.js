// Shows the documentation site on this computer, a browser that is installed as a Flatpak
// can only open single files and would miss the styles
import { GET, listen, router, serveStatic } from '../lib/index.js'

const app = router([
  GET('/*', serveStatic({ root: 'site' }))
])
const { server } = await listen({ port: Number(process.env.PORT ?? 8080), host: '127.0.0.1' }, app)

console.log(`Docs are at http://octoris.localhost:${server.address().port}`)
