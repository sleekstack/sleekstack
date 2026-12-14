import { Db } from '@sleekstack/db'
import { Effect } from 'effect'

export default Effect.gen(function* () {
  const sql = yield* Db
  yield* sql`ALTER TABLE articles ADD COLUMN cover_key TEXT`
  yield* sql`CREATE UNIQUE INDEX article_cover ON articles(cover_key)`
  // SQLite can reuse the last deleted INTEGER PRIMARY KEY, even for the same author and slug.
  yield* sql`ALTER TABLE articles ADD COLUMN editor_id TEXT`
  for (const { id } of yield* sql<{ id: number }>`SELECT id FROM articles`)
    yield* sql`UPDATE articles SET editor_id = ${crypto.randomUUID()} WHERE id = ${id}`
  yield* sql`CREATE UNIQUE INDEX article_editor ON articles(editor_id)`
  yield* sql`ALTER TABLE drafts RENAME TO old_drafts`
  yield* sql`CREATE TABLE drafts (
    author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target TEXT NOT NULL,
    article_id INTEGER REFERENCES articles(id) ON DELETE CASCADE,
    title TEXT NOT NULL, description TEXT NOT NULL, body TEXT NOT NULL, tag_list TEXT NOT NULL,
    updated_at TEXT NOT NULL, revision TEXT NOT NULL CHECK (revision <> ''),
    cover_action TEXT NOT NULL DEFAULT 'keep' CHECK (cover_action IN ('keep','remove','replace')),
    cover_key TEXT UNIQUE,
    CHECK ((cover_action = 'replace') = (cover_key IS NOT NULL)),
    CHECK ((article_id IS NULL AND (target = '' OR target LIKE 'orphan:%')) OR (article_id IS NOT NULL AND target <> '')),
    PRIMARY KEY (author_id, target)
  )`
  for (const row of yield* sql<{ author_id: number; target: string; article_id: number | null }>`
    SELECT d.*, a.id AS article_id FROM old_drafts d LEFT JOIN articles a
      ON a.slug = d.target AND a.author_id = d.author_id AND d.target <> ''`) {
    // Preserve unmatched text outside the slug namespace, even if the old slug is reused.
    const target = row.target && row.article_id === null ? `orphan:${row.target}` : row.target
    yield* sql`INSERT INTO drafts ${sql.insert({ ...row, target, revision: crypto.randomUUID() })}`
  }
  yield* sql`DROP TABLE old_drafts`
  yield* sql`CREATE TABLE retired_covers (cover_key TEXT PRIMARY KEY)`
})
