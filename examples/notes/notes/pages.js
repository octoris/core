import { html } from 'octoris'
import { field, textField } from '../pages/forms.js'
import { page } from '../pages/page.js'

/**
 * @sig noteItem : Note -> Html
 */
function noteItem ({ id, title, updatedAt, shareToken }) {
  const day = new Date(updatedAt).toISOString().slice(0, 10)

  return html`<li><a href="/notes/${id}">${title}</a> <small>${day}${shareToken && ', shared'}</small></li>`
}

/**
 * @sig listPage : (User, Note[]) -> Response
 */
export function listPage (user, notes) {
  return page(200, { title: 'Your notes', user }, notes.length > 0
    ? html`<ul>${notes.map(noteItem)}</ul>`
    : html`<p>You don't have any notes yet. <a href="/notes/new">Write your first one</a></p>`)
}

/**
 * The page to write a new note or change one, with what went wrong the last time
 * @sig editPage : (Number, { user : User, heading : String, note : Note, errors : Object }) -> Response
 */
export function editPage (status, { user, heading, note = {}, errors = {} }) {
  return page(status, { title: heading, user }, html`
    <form method="post" action="${note.id ? `/notes/${note.id}` : '/notes'}">
      ${field({ name: 'title', label: 'Title', value: note.title, error: errors.title, autocomplete: 'off' })}
      ${textField({ name: 'text', label: 'Text', value: note.text, error: errors.text })}
      <button>Save</button>
    </form>`)
}

/**
 * The part of a note that is about sharing it
 * @sig sharing : Note -> Html
 */
function sharing ({ id, shareToken }) {
  return shareToken
    ? html`
      <p>Anyone with <a href="/shared/${shareToken}">this link</a> can read this note.</p>
      <form method="post" action="/notes/${id}/unshare"><button>Stop sharing</button></form>`
    : html`<form method="post" action="/notes/${id}/share"><button>Share with a link</button></form>`
}

/**
 * @sig notePage : (User, Note) -> Response
 */
export function notePage (user, note) {
  return page(200, { title: note.title, user }, html`
    <div class="note">${note.text}</div>
    <p><a href="/notes/${note.id}/edit">Edit this note</a></p>
    ${sharing(note)}
    <details>
      <summary>Delete this note</summary>
      <form method="post" action="/notes/${note.id}/delete"><button>Yes, delete it forever</button></form>
    </details>`)
}

/**
 * @sig sharedPage : (User | undefined, { title : String, text : String, author : String }) -> Response
 */
export function sharedPage (user, { title, text, author }) {
  return page(200, { title, user }, html`
    <p>Shared by ${author}</p>
    <div class="note">${text}</div>`)
}
