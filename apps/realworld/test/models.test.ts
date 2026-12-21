import { snapshotOf } from '@sleekstack/model/migrations'
import { Effect } from 'effect'
import * as fs from 'node:fs'
import { expect, it } from 'vitest'
import { models } from '../modules/shared/models'
import { Db } from '../modules/shared/services/db'
import { articleDatabases, runArticles } from './article-database'
import { indexNames } from './indexes'

const snapshot = snapshotOf(models)

/** Each table's columns as the Models define them, with their nullability. */
const defined = Object.entries(snapshot).map(
  ([table, { columns }]) =>
    [
      table,
      Object.fromEntries(Object.entries(columns).map(([name, column]) => [name, column.null ? 'null' : 'not null'])),
    ] as const,
)

it('has no Model change without its Migration: run `sleekstack make:migration <name>`', () => {
  const stored = new URL('../modules/shared/services/migrations/models.json', import.meta.url)
  expect(snapshot).toEqual(JSON.parse(fs.readFileSync(stored, 'utf8')))
})

for (const [name, url] of articleDatabases) {
  it.skipIf(!url)(`${name}: the Models name every migrated column with its nullability`, async () => {
    await runArticles(url!)(
      Effect.gen(function* () {
        const db = yield* Db
        for (const [table, expected] of defined) {
          const rows = yield* db.onDialectOrElse({
            pg: () => db<{ name: string; required: boolean }>`
              SELECT column_name AS name, is_nullable = 'NO' AS required FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = ${table}`,
            // An INTEGER PRIMARY KEY is the rowid: never null, though not declared NOT NULL.
            orElse: () => db<{ name: string; required: number }>`
              SELECT name, "notnull" OR pk > 0 AS required FROM pragma_table_info(${table})`,
          })
          const migrated = Object.fromEntries(rows.map((c) => [c.name, c.required ? 'not null' : 'null']))
          expect(migrated, table).toEqual(expected)
        }
      }),
    )
  })

  it.skipIf(!url)(`${name}: the migrated database has every declared index and check`, async () => {
    await runArticles(url!)(
      Effect.gen(function* () {
        const db = yield* Db
        for (const [table, { indexes }] of Object.entries(snapshot))
          expect(yield* indexNames(table), table).toEqual(expect.arrayContaining(Object.keys(indexes ?? {})))
        expect(snapshot.articles?.indexes).toMatchObject({
          articles_feed: {
            columns: [
              ['created_at', 'desc'],
              ['id', 'desc'],
            ],
          },
          articles_author: { columns: [['author_id', 'asc']] },
        })
        // The follow check refuses a self-follow; it runs last, since a failed statement ends a Postgres transaction.
        yield* db`INSERT INTO users (id, username, email, password_hash) VALUES (91, 'self', 'self@conduit.test', 'x')`
        const self = yield* Effect.exit(db`INSERT INTO follows (follower_id, followed_id) VALUES (91, 91)`)
        expect(self._tag).toBe('Failure')
      }),
    )
  })

  it.skipIf(!url)(`${name}: the migrated date, tag and digest column types match the Models`, async () => {
    await runArticles(url!)(
      Effect.gen(function* () {
        const db = yield* Db
        const pg = name === 'Postgres'
        for (const [table, column, expected] of [
          ['comments', 'created_at', pg ? 'timestamp(3) with time zone' : 'text'],
          ['comments', 'updated_at', pg ? 'timestamp(3) with time zone' : 'text'],
          ['drafts', 'tag_list', pg ? 'jsonb' : 'text'],
          ['users', 'weekly_digest', pg ? 'boolean' : 'integer'],
        ] as const) {
          const rows = yield* db.onDialectOrElse({
            pg: () => db<{ type: string }>`SELECT format_type(atttypid, atttypmod) AS type
              FROM pg_attribute WHERE attrelid = to_regclass(${table}) AND attname = ${column}`,
            orElse: () => db<{ type: string }>`SELECT lower(type) AS type
              FROM pragma_table_info(${table}) WHERE name = ${column}`,
          })
          expect(rows, `${table}.${column}`).toEqual([{ type: expected }])
        }
      }),
    )
  })
}
