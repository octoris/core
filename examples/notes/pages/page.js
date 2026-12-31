import { html, send, withHeaders } from 'octoris'

/**
 * The links at the top, these depend on who is looking
 * @sig navigation : User | undefined -> Html
 */
function navigation (user) {
  return user
    ? html`
      <span>Hi ${user.name}!</span>
      <form method="post" action="/logout"><button>Log out</button></form>`
    : html`
      <a href="/login">Log in</a>
      <a href="/signup">Sign up</a>`
}

/**
 * Puts the layout around some content and sends it
 * @sig page : (Number, { title : String, user : User | undefined }, Html) -> Response
 */
export function page (status, { title, user }, content) {
  // These can be different for each user, so a browser should not keep them around
  return withHeaders({ 'cache-control': 'no-store' }, send(status, html`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} - Notes</title>
    <link rel="stylesheet" href="/public/style.css">
  </head>
  <body>
    <header>
      <a href="/"><strong>Notes</strong></a>
      <nav aria-label="Main">${navigation(user)}</nav>
    </header>
    <main>
      <h1>${title}</h1>
      ${content}
    </main>
  </body>
</html>`))
}
