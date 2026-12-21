import { Effect } from 'effect'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Db, database, downsFrom, type Migration, migrationStatus, rollback } from '../index'

const migrations: Record<string, Migration> = {
  '0001_notes': Effect.flatMap(Db, (sql) => sql`CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)`),
  '0002_titles': Effect.flatMap(Db, (sql) => sql`ALTER TABLE notes ADD COLUMN title TEXT`),
}
const downs: Record<string, Migration> = {
  '0002_titles': Effect.flatMap(Db, (sql) => sql`ALTER TABLE notes DROP COLUMN title`),
}

let cleanup: (() => Promise<void>) | undefined
afterEach(async () => {
  await cleanup?.()
  cleanup = undefined
  delete process.env.SLEEK_DB_MIGRATE
})

/** A database of this test's own: a temporary SQLite file, or a new Postgres schema. */
const own = async (url: string | undefined) => {
  if (!url) {
    const dir = mkdtempSync(join(tmpdir(), 'db-migrations-'))
    cleanup = async () => rmSync(dir, { recursive: true, force: true })
    return join(dir, 'db.sqlite')
  }
  const schema = `db_migrations_${randomUUID().replaceAll('-', '')}`
  const run = (sql: string) =>
    Effect.runPromise(
      Effect.provide(
        Effect.flatMap(Db, (db) => db.unsafe(sql)),
        database({ url }),
      ),
    )
  await run(`CREATE SCHEMA ${schema}`)
  cleanup = () => run(`DROP SCHEMA ${schema} CASCADE`).then(() => undefined)
  const scoped = new URL(url)
  scoped.searchParams.set('options', `-c search_path=${schema}`)
  return scoped.href
}

it('keys the down exports by Migration, leaving out files without one', () => {
  const down = Effect.void
  expect(downsFrom({ './migrations/0001_a.ts': { down }, './migrations/0002_b.ts': {} })).toEqual({ '0001_a': down })
})

describe.each([
  ['SQLite', undefined],
  ['Postgres', process.env.TEST_POSTGRES_URL],
])('%s', (dialect, url) => {
  it.skipIf(dialect === 'Postgres' && !url)('reports, skips and rolls back Migrations', async () => {
    const file = await own(url)
    const run = <A, E>(effect: Effect.Effect<A, E, Db>, ran: Record<string, Migration> = migrations) =>
      Effect.runPromise(Effect.provide(effect, database({ url: file, migrations: ran })))
    const status = migrationStatus(migrations)

    expect(await run(status, {})).toEqual([
      { id: '0001_notes', applied: false },
      { id: '0002_titles', applied: false },
    ])
    expect(await run(status, { '0001_notes': migrations['0001_notes']! })).toEqual([
      { id: '0001_notes', applied: true },
      { id: '0002_titles', applied: false },
    ])
    // With SLEEK_DB_MIGRATE=false, building Db runs none, so the status shows what is still pending.
    process.env.SLEEK_DB_MIGRATE = 'false'
    expect((await run(status)).map((m) => m.applied)).toEqual([true, false])
    delete process.env.SLEEK_DB_MIGRATE
    expect((await run(status)).map((m) => m.applied)).toEqual([true, true])

    process.env.SLEEK_DB_MIGRATE = 'false'
    await run(Effect.flatMap(Db, (sql) => sql`INSERT INTO notes (id, body, title) VALUES (1, 'kept', 't')`))
    expect(await run(rollback(migrations, downs))).toBe('0002_titles')
    expect((await run(status)).map((m) => m.applied)).toEqual([true, false])
    expect(await run(Effect.flatMap(Db, (sql) => sql`SELECT * FROM notes`))).toEqual([{ id: 1, body: 'kept' }])
    // 0001 has no down: refused, and nothing changes.
    await expect(run(rollback(migrations, downs))).rejects.toThrow('0001_notes has no down Migration')
    expect((await run(status)).map((m) => m.applied)).toEqual([true, false])
  })
})
