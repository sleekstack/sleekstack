import { database, migrationStatus, rollback } from '@sleekstack/db'
import { testRunner } from '@sleekstack/testing'
import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { Db, downs, migrations } from '../modules/shared/services/db'
import { articles } from './articles-effects'
import { isolatedDatabase } from './isolated-database'
import { actingAs, testAppOn } from './support'

const postgresUrl = process.env.CONDUIT_FIELD_TEST_POSTGRES_URL
const upTo = (last: number) =>
  Object.fromEntries(Object.entries(migrations).filter(([key]) => Number(key.split('_')[0]) <= last))

const seed = (created: string) =>
  Effect.gen(function* () {
    const db = yield* Db
    yield* db`INSERT INTO users (id, username, email, password_hash) VALUES (11, 'writer', 'w@conduit.test', 'x')`
    yield* db`INSERT INTO articles (id, slug, author_id, title, description, body, created_at, updated_at) VALUES
      (21, 'first', 11, 't', 'd', 'b', '2024-02-29T00:00:00.001Z', '2024-03-01T10:20:30.400Z'),
      (22, 'second', 11, 't', 'd', 'b', ${created}, '2024-03-02T00:00:00.000Z')`
  })

const dates = Effect.flatMap(
  Db,
  (db) => db<{ slug: string; created_at: string; updated_at: string }>`
    SELECT slug, CAST(created_at AS TEXT) AS created_at, CAST(updated_at AS TEXT) AS updated_at
    FROM articles ORDER BY id`,
)
const columnType = Effect.flatMap(Db, (db) =>
  db.onDialectOrElse({
    pg: () => db<{ type: string }>`SELECT format_type(atttypid, atttypmod) AS type FROM pg_attribute
      WHERE attrelid = to_regclass('articles') AND attname = 'created_at'`,
    orElse: () => db<{ type: string }>`SELECT lower(type) AS type FROM pragma_table_info('articles')
      WHERE name = 'created_at'`,
  }),
)

for (const [dialect, url] of [
  ['SQLite', undefined],
  ['Postgres', postgresUrl],
] as const) {
  describe.skipIf(dialect === 'Postgres' && !url)(dialect, () => {
    it('turns populated article dates into datetimes with the same REST strings, and rolls back', async () => {
      await isolatedDatabase(url, async (url) => {
        const on = <A, E>(effect: Effect.Effect<A, E, Db>, ran = upTo(9)) =>
          Effect.runPromise(effect.pipe(Effect.provide(database({ url, migrations: ran }))))
        const before = await on(Effect.andThen(seed('2024-02-29T00:00:00.002Z'), dates))

        // The app's Db runs 0010; REST answers the dates it answered as text.
        const listed = await testRunner(testAppOn(url))(actingAs(undefined)(articles.list({})))
        expect(listed.articles.map((a) => [a.slug, a.createdAt, a.updatedAt]).sort()).toEqual(
          before.map((row) => [row.slug, row.created_at, row.updated_at]).sort(),
        )
        // A published day matches by time, as it matched by text.
        const day = await testRunner(testAppOn(url))(
          actingAs(undefined)(articles.list({ since: '2024-02-29', until: '2024-02-29' })),
        )
        expect(day.articles.map((a) => a.slug).sort()).toEqual(['first', 'second'])
        expect(await on(columnType, {})).toEqual([
          { type: dialect === 'Postgres' ? 'timestamp(3) with time zone' : 'text' },
        ])

        // Later Migrations roll back first.
        expect(await on(rollback(migrations, downs), {})).toBe('0011_account_roles')
        expect(await on(rollback(migrations, downs), {})).toBe('0010_article_dates')
        expect(await on(columnType, {})).toEqual([{ type: 'text' }])
        expect(await on(dates, {})).toEqual(before)
        const status = await on(migrationStatus(migrations), {})
        expect(status.filter((m) => !m.applied).map((m) => m.id)).toEqual(['0010_article_dates', '0011_account_roles'])
      })
    })

    it('stops at a stored date that is not a datetime, leaving the database at 0009', async () => {
      await isolatedDatabase(url, async (url) => {
        const on = <A, E>(effect: Effect.Effect<A, E, Db>, ran: Record<string, unknown> = upTo(9)) =>
          Effect.runPromise(effect.pipe(Effect.provide(database({ url, migrations: ran as never }))))
        await on(seed('not a date'))
        await expect(on(Effect.void, migrations)).rejects.toThrow()
        const status = await on(migrationStatus(migrations), {})
        expect(status.filter((m) => !m.applied).map((m) => m.id)).toEqual(['0010_article_dates', '0011_account_roles'])
        expect((await on(dates, {}))[1]?.created_at).toBe('not a date')
      })
    })
  })
}
