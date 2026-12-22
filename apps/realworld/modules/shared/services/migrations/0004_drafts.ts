import { Effect } from 'effect'
import { Db } from '@sleekstack/db'

/** Each author's unpublished editor text, one row per editor: `target` is the edited article's slug, `''` for a new one. */
export default Effect.flatMap(
  Db,
  (sql) => sql`CREATE TABLE drafts (
  author_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  target TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  body TEXT NOT NULL,
  tag_list TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (author_id, target)
)`,
)
