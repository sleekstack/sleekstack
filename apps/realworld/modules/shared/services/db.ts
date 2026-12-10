import { Db, type Migration, sqlite } from '@sleekstack/db'
import { Effect } from 'effect'

/** The SQL database: `@sleekstack/db`'s `Db`, a server-only service absent from every client layer. */
export { Db }

// Idempotent (every statement is `IF NOT EXISTS`), so a database made before migrations existed is kept. Email and
// username are unique case-insensitively.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  bio TEXT,
  image TEXT
);
CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followed_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id <> followed_id)
);
CREATE TABLE IF NOT EXISTS articles (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  body TEXT NOT NULL,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS articles_feed ON articles (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS articles_author ON articles (author_id);
CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS article_tags (
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (article_id, tag_id)
);
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, article_id)
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`

/** The migrations, by id: each runs once per database file. */
export const migrations: Record<string, Migration> = {
  // shortcut: the schema is split on `;`, so no statement may hold one; write a later migration as tagged statements.
  '0001_init': Effect.flatMap(Db, (sql) =>
    Effect.forEach(
      SCHEMA.split(';').filter((statement) => statement.trim()),
      (statement) => sql.unsafe(statement),
      { discard: true },
    ),
  ),
}

/**
 * The database at `path` (`:memory:` in tests), its directory created if missing, with foreign keys on and the
 * migrations run. The connection closes with the Layer's scope.
 */
export const DbLive = (path = './data/conduit.db') => sqlite({ filename: path, migrations })
