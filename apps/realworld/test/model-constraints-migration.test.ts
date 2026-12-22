import { database } from '@sleekstack/db'
import { snapshotOf } from '@sleekstack/model/migrations'
import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { models } from '../modules/shared/models'
import { Db, migrations } from '../modules/shared/services/db'
import { indexNames } from './indexes'
import { isolatedDatabase } from './isolated-database'

const postgresUrl = process.env.CONDUIT_FIELD_TEST_POSTGRES_URL
const before = Object.fromEntries(Object.entries(migrations).filter(([key]) => Number(key.split('_')[0]) <= 8))
const tables = ['users', 'follows', 'articles', 'tags', 'article_tags', 'favorites', 'comments', 'drafts'] as const

const counts = Effect.forEach(tables, (table) =>
  Effect.flatMap(Db, (db) => db<{ n: number }>`SELECT CAST(count(*) AS INTEGER) AS n FROM ${db(table)}`).pipe(
    Effect.map(([row]) => [table, Number(row!.n)] as const),
  ),
)

const seed = Effect.gen(function* () {
  const db = yield* Db
  yield* db`INSERT INTO users (id, username, email, password_hash) VALUES
    (11, 'writer', 'writer@conduit.test', 'unused'), (12, 'reader', 'reader@conduit.test', 'unused')`
  yield* db`INSERT INTO follows (follower_id, followed_id) VALUES (12, 11)`
  yield* db`INSERT INTO articles (id, slug, author_id, title, description, body, created_at, updated_at)
    VALUES (21, 'kept', 11, 't', 'd', 'b', '2024-01-01T00:00:00.000Z', '2024-01-01T00:00:00.000Z')`
  yield* db`INSERT INTO tags (id, name) VALUES (31, 'kept')`
  yield* db`INSERT INTO article_tags (article_id, tag_id) VALUES (21, 31)`
  yield* db`INSERT INTO favorites (user_id, article_id) VALUES (12, 21)`
  yield* db`INSERT INTO comments (article_id, author_id, body, created_at, updated_at)
    VALUES (21, 12, 'kept', '2024-01-01T00:00:00.000Z', '2024-01-01T00:00:00.000Z')`
  yield* db`INSERT INTO drafts (author_id, target, article_id, title, description, body, tag_list, updated_at, revision)
    VALUES (11, 'kept', 21, 't', 'd', 'b', '[]', '2024-01-01T00:00:00.000Z', 'r')`
})

for (const [dialect, url] of [
  ['SQLite', undefined],
  ['Postgres', postgresUrl],
] as const) {
  describe.skipIf(dialect === 'Postgres' && !url)(dialect, () => {
    it('adds an index for each foreign key to a populated 0008 database, keeping every row', async () => {
      await isolatedDatabase(url, async (url) => {
        const run = <A, E>(effect: Effect.Effect<A, E, Db>, all = false) =>
          Effect.runPromise(effect.pipe(Effect.provide(database({ url, migrations: all ? migrations : before }))))
        const rows = await run(Effect.andThen(seed, counts))
        expect(rows.every(([, n]) => n >= 1)).toBe(true)
        const after = await run(Effect.all({ rows: counts, indexes: Effect.forEach(tables, indexNames) }), true)
        expect(after.rows).toEqual(rows)
        const expected = Object.values(snapshotOf(models)).flatMap((table) => Object.keys(table.indexes ?? {}))
        expect(after.indexes.flat()).toEqual(expect.arrayContaining(expected))
        expect(expected).toEqual(
          expect.arrayContaining([
            'articles_feed',
            'articles_author',
            'follows_followed_id_idx',
            'article_tags_tag_id_idx',
            'favorites_article_id_idx',
            'comments_article_id_idx',
            'comments_author_id_idx',
            'drafts_article_id_idx',
          ]),
        )
      })
    })
  })
}
