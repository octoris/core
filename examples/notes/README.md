# Notes

A small but complete app made with Octoris. You can write notes, change them, and share them with a link. There is a JSON API for the same notes too.

It has no dependencies besides Octoris, because Node.js comes with a database.

## Try it

You need Node.js 24 or newer. From the main folder of this repo:

```sh
npm install
npm run notes
```

Then open http://localhost:3000 and sign up. Everything is saved in `examples/notes/notes.db`, delete that file to start over.

These settings are optional:

| Setting | What it does |
|---|---|
| `PORT` | The port to use, `3000` by default |
| `DATABASE` | Where to save everything |

> [!NOTE]
> Logging in needs HTTPS or `localhost`, because the cookie is `secure`. On another address, or in a browser that doesn't make an exception for `localhost`, you won't stay logged in.

## A tour

Each folder is about one part of the app, instead of one kind of file:

| Where | What is in there |
|---|---|
| `index.js` | Opens the database and starts the server |
| `app.js` | Puts all the routes and middleware together |
| `database.js` | The tables |
| `middleware.js` | Finding the user, security headers, and refusing forms from other websites |
| `accounts/` | Signing up, logging in and logging out |
| `notes/` | Writing, changing, deleting and sharing notes |
| `api/` | The JSON API |
| `pages/` | The layout and form fields that all pages use |
| `tests/` | The tests, these don't need a server |

A few places to start reading:

- **`notes/routes.js`** shows how groups and `wrap` work together. `requireUser` covers every note, and `withNote` finds the right one, so no handler has to check that
- **`notes/pages.js`** has pages made with `html`, which escapes everything a user wrote
- **`accounts/sessions.js`** shows how to log someone in with a cookie
- **`tests/notes.spec.js`** tests the whole app by calling it like a function

## The API

Get a token with your name and password:

```sh
curl http://localhost:3000/api/session \
  -H 'content-type: application/json' \
  -d '{"name":"jim","password":"correct horse"}'
```

Send it along with every other request:

```sh
curl http://localhost:3000/api/notes -H 'authorization: Bearer <your token>'
```

| Request | What it does |
|---|---|
| `POST /api/session` | Gives you a token |
| `DELETE /api/session` | Makes your token stop working |
| `GET /api/notes` | All your notes |
| `POST /api/notes` | Adds a note, with a `title` and `text` |
| `GET /api/notes/:id` | One note |
| `PUT /api/notes/:id` | Changes a note |
| `DELETE /api/notes/:id` | Deletes a note |

## Before you use this for real

This is an example, so some things are left out:

- **Nothing limits how often someone can try a password**
- **There is no way to reset a password**
- **The database runs in the same thread as the server**
