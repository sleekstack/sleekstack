import { snapshotOf } from '@sleekstack/model/migrations'
import { Effect } from 'effect'
import * as fs from 'node:fs'
import { expect, it } from 'vitest'
import { models } from '../modules/shared/models'
import { Db } from '../modules/shared/services/db'
import { articleDatabases, runArticles } from './article-database'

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
}
