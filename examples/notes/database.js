import { DatabaseSync } from 'node:sqlite'

const schema = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password TEXT NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    share_token TEXT UNIQUE
  ) STRICT;

  CREATE INDEX IF NOT EXISTS notes_by_user ON notes (user_id, updated_at);
`

/**
 * Opens the database and makes the tables. Tests use ':memory:', so each one starts empty
 * @sig openDatabase : String -> Database
 */
export function openDatabase (file) {
  const db = new DatabaseSync(file)

  db.exec(schema)

  return db
}
