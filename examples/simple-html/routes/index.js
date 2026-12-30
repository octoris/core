import path from 'node:path'
import fs from 'node:fs'
import { promisify } from 'node:util'
import { router, response, methods } from '../../../lib/index.js'
const { send } = response
const { route, fixed, composeRoutes } = router
const { GET } = methods
const readFile = promisify(fs.readFile)
const OK = send(200)
const ERR = send(500)

function middleware (ctx) {
  ctx.response.cool = 'What what!'

  return ctx
}

function homeHandler ({ response }) {
  console.log(response.cool)
  return readFile(path.resolve(import.meta.dirname, 'pages', 'home.html'))
    .then(data => {
      response
        .setHeaders({
          cool: 'kid',
          foo: 'bar'
        })

      return OK(data)
    })
    .catch(ERR)
}

function aboutHandler () {
  return readFile(path.resolve(import.meta.dirname, 'pages', 'about.html'))
    .then(OK)
    .catch(ERR)
}

const home = route(['home'], [
  GET(homeHandler)
], [middleware])

const about = route([fixed('about')], [
  GET(aboutHandler)
])

export default composeRoutes({ logger: true }, [about, home])
