import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { Db, type Migration, sqlite } from '../index'

const runs: string[] = []
const migrations: Record<string, Migration> = {
  '0001_users': Effect.gen(function* () {
    runs.push('users')
    const sql = yield* Db
    yield* sql`CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, admin INTEGER NOT NULL)`
  }),
  // A `function*` migration runs as Effect.gen runs it.
  *'0002_posts'() {
    runs.push('posts')
    const sql = yield* Db
    yield* sql`CREATE TABLE posts (id INTEGER PRIMARY KEY, author_id INTEGER NOT NULL REFERENCES users(id))`
  },
}

const withDb = <A, E>(filename: string, effect: Effect.Effect<A, E, Db>) =>
  Effect.runPromise(Effect.provide(effect, sqlite({ filename, migrations })))

describe('sqlite', () => {
  it('runs each migration once, in id order, and keeps the data in the file', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sleekstack-db-')), 'nested', 'app.db')
    runs.length = 0
    await withDb(
      file,
      Effect.flatMap(Db, (sql) => sql`INSERT INTO users ${sql.insert({ name: 'ada', admin: true })}`),
    )
    const rows = await withDb(
      file,
      Effect.flatMap(Db, (sql) => sql<{ name: string; admin: number }>`SELECT name, admin FROM users`),
    )
    expect(runs).toEqual(['users', 'posts'])
    expect(rows).toEqual([{ name: 'ada', admin: 1 }])
  })

  it('rolls back a failed commit before the connection is reused', async () => {
    await withDb(
      ':memory:',
      Effect.gen(function* () {
        const sql = yield* Db
        yield* sql`CREATE TABLE deferred_posts (
          author_id INTEGER REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED
        )`
        const error = yield* Effect.flip(sql.withTransaction(sql`INSERT INTO deferred_posts VALUES (999)`))
        expect(String(error.reason.cause)).toContain('FOREIGN KEY constraint failed')
        expect(yield* sql`SELECT author_id FROM deferred_posts`).toEqual([])

        yield* sql.withTransaction(sql`INSERT INTO users (id, name, admin) VALUES (999, 'ada', 0)`)
        expect(yield* sql`SELECT name FROM users`.values).toEqual([['ada']])
      }),
    )
  })

  it('returns inserted ids, enforces foreign keys, and rolls a failed transaction back', async () => {
    const result = await withDb(
      ':memory:',
      Effect.gen(function* () {
        const sql = yield* Db
        const [user] = yield* sql<{
          id: number
        }>`INSERT INTO users ${sql.insert({ name: 'ada', admin: false })} RETURNING id`
        const orphan = yield* Effect.flip(sql`INSERT INTO posts ${sql.insert({ author_id: 999 })}`)
        const rolledBack = yield* Effect.flip(
          sql.withTransaction(
            Effect.andThen(
              sql`INSERT INTO users ${sql.insert({ name: 'bob', admin: false })}`,
              sql`INSERT INTO users ${sql.insert({ name: 'ada', admin: false })}`,
            ),
          ),
        )
        const names = yield* sql`SELECT name FROM users ORDER BY name`.values
        return {
          id: user!.id,
          orphan: [orphan.reason._tag, String(orphan.reason.cause)],
          rolledBack: [rolledBack.reason._tag, String(rolledBack.reason.cause)],
          names,
        }
      }),
    )
    expect(result).toEqual({
      id: 1,
      orphan: ['ConstraintError', expect.stringContaining('FOREIGN KEY constraint failed')],
      rolledBack: ['UniqueViolation', expect.stringContaining('UNIQUE constraint failed: users.name')],
      names: [['ada']],
    })
  })
})
