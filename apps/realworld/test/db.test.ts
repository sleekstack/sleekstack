import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { Effect } from 'effect'
import { afterEach, expect, it } from 'vitest'
import { Db, DbLive } from '../modules/shared/services/db'

const withDb = <A, E>(file: string, f: (sql: Db) => Effect.Effect<A, E>) =>
  Effect.runPromise(Effect.provide(Effect.flatMap(Db, f), DbLive(file)))

const now = new Date(0).toISOString()
const seed = (sql: Db) =>
  Effect.andThen(
    sql`INSERT INTO users (id, email, username, password_hash) VALUES (1, 'a@x.io', 'a', 'h')`,
    sql`INSERT INTO articles (id, slug, title, description, body, author_id, created_at, updated_at)
      VALUES (1, 's', 't', 'd', 'b', 1, ${now}, ${now})`,
  )
const count = (sql: Db, table: string) =>
  Effect.map(sql<{ n: number }>`SELECT count(*) AS n FROM ${sql(table)}`, ([row]) => row!.n)

let dir: string | undefined
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }))

it('creates the data directory, and keeps its rows on a second boot, which runs no migration again', async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'realworld-db-'))
  const file = path.join(dir, 'data', 'conduit.db')
  await withDb(file, seed)
  expect(existsSync(file)).toBe(true)
  expect(await withDb(file, (sql) => count(sql, 'articles'))).toBe(1)
  expect(await withDb(file, (sql) => sql`SELECT migration_id, name FROM effect_sql_migrations`)).toEqual([
    { migration_id: 1, name: 'init' },
    { migration_id: 2, name: 'email_verified' },
    { migration_id: 3, name: 'article_views' },
    { migration_id: 4, name: 'drafts' },
    { migration_id: 5, name: 'session_epoch' },
    { migration_id: 6, name: 'article_covers' },
    { migration_id: 7, name: 'cover_dimensions' },
    { migration_id: 8, name: 'model_fields' },
    { migration_id: 9, name: 'foreign_key_indexes' },
    { migration_id: 10, name: 'article_dates' },
    { migration_id: 11, name: 'account_roles' },
  ])
})

it('enforces foreign keys', async () => {
  await expect(
    withDb(':memory:', (sql) =>
      Effect.mapError(
        sql`INSERT INTO articles (slug, title, description, body, author_id, created_at, updated_at)
          VALUES ('s', 't', 'd', 'b', 99, ${now}, ${now})`,
        (e) => e.cause,
      ),
    ),
  ).rejects.toThrow(/FOREIGN KEY/)
})

it('deleting an article deletes its tags, favorites and comments', async () => {
  const left = await withDb(':memory:', (sql) =>
    Effect.gen(function* () {
      yield* seed(sql)
      yield* sql`INSERT INTO tags (id, name) VALUES (1, 'x')`
      yield* sql`INSERT INTO article_tags VALUES (1, 1)`
      yield* sql`INSERT INTO favorites VALUES (1, 1)`
      yield* sql`INSERT INTO comments (article_id, author_id, body, created_at, updated_at)
        VALUES (1, 1, 'c', ${now}, ${now})`
      yield* sql`DELETE FROM articles WHERE id = 1`
      return yield* Effect.forEach(['article_tags', 'favorites', 'comments'], (t) => count(sql, t))
    }),
  )
  expect(left).toEqual([0, 0, 0])
})
