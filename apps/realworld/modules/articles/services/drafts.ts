import { Effect } from 'effect'
import type { ArticleDraft } from '..'
import { requireViewer } from '../../identity/services/identity'
import { Db } from '../../shared/services/db'
import { now } from './articles'

interface Row {
  readonly title: string
  readonly description: string
  readonly body: string
  readonly tag_list: string
}

/** The viewer's draft for `target` (an article's slug, `''` for a new article), or null: nobody else's is ever read. */
export const savedDraft = (target: string) =>
  Effect.gen(function* () {
    const sql = yield* Db
    const viewer = yield* requireViewer
    const [row] = yield* sql<Row>`
      SELECT title, description, body, tag_list FROM drafts WHERE author_id = ${viewer.id} AND target = ${target}`.pipe(
      Effect.orDie,
    )
    return row
      ? ({
          title: row.title,
          description: row.description,
          body: row.body,
          tagList: JSON.parse(row.tag_list) as string[],
        } satisfies ArticleDraft)
      : null
  })

/** Keeps `draft` as the viewer's for `target`, replacing the one before. It never touches an article. */
export const saveDraft = (target: string, draft: ArticleDraft) =>
  Effect.gen(function* () {
    const sql = yield* Db
    const viewer = yield* requireViewer
    const row = {
      author_id: viewer.id,
      target,
      title: draft.title,
      description: draft.description,
      body: draft.body,
      tag_list: JSON.stringify(draft.tagList),
      updated_at: yield* now,
    }
    yield* sql`INSERT INTO drafts ${sql.insert(row)}
      ON CONFLICT (author_id, target) DO UPDATE SET title = ${row.title}, description = ${row.description},
        body = ${row.body}, tag_list = ${row.tag_list}, updated_at = ${row.updated_at}`.pipe(Effect.orDie)
  })

/** Drops the viewer's draft for `target`: once it is published. */
export const discardDraft = (target: string) =>
  Effect.gen(function* () {
    const sql = yield* Db
    const viewer = yield* requireViewer
    yield* sql`DELETE FROM drafts WHERE author_id = ${viewer.id} AND target = ${target}`.pipe(Effect.orDie)
  })
