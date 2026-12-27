import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { text } from 'node:stream/consumers'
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

const newFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sleekstack-db-')), 'app.db')

/** Runs `source` in another Node process, up to the first line it prints. */
const inProcess = async (source: string): Promise<ChildProcess> => {
  const child = spawn(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', source],
    { cwd: path.join(import.meta.dirname, '../..'), stdio: ['pipe', 'pipe', 'pipe'] },
  )
  await Promise.race([once(child.stdout!, 'data'), once(child, 'exit')])
  return child
}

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

  // The wait blocks this process's thread, so the lock is held by another process.
  it('waits for another process to finish its transaction', async () => {
    const file = newFile()
    await withDb(file, Effect.void)
    const holder = await inProcess(`
      import { DatabaseSync } from 'node:sqlite'
      const db = new DatabaseSync(${JSON.stringify(file)})
      db.exec("BEGIN IMMEDIATE; INSERT INTO users (name, admin) VALUES ('ada', 0)")
      console.log('locked')
      setTimeout(() => db.exec('COMMIT'), 300)`)
    const names = await withDb(
      file,
      Effect.gen(function* () {
        const sql = yield* Db
        // Reads before it writes: a transaction that took its lock at the write could not wait for the other one.
        yield* sql.withTransaction(
          Effect.andThen(
            sql`SELECT name FROM users`,
            sql`INSERT INTO users ${sql.insert({ name: 'bob', admin: false })}`,
          ),
        )
        return yield* sql`SELECT name FROM users ORDER BY name`.values
      }),
    )
    if (holder.exitCode === null) await once(holder, 'exit')
    expect(names).toEqual([['ada'], ['bob']])
  })

  it('lets processes started together build one new database', { timeout: 60_000 }, async () => {
    const source = (file: string) => `
      import { once } from 'node:events'
      import { Effect, Layer } from 'effect'
      import { Db, sqlite } from './src/sqlite.ts'
      const table = (name) => Effect.flatMap(Db, (sql) => sql.unsafe('CREATE TABLE ' + name + ' (id INTEGER PRIMARY KEY)'))
      const migrations = { '0001_users': table('users'), '0002_posts': table('posts') }
      console.log('ready')
      await once(process.stdin, 'data')
      await Effect.runPromise(Effect.scoped(Layer.build(sqlite({ filename: ${JSON.stringify(file)}, migrations }))))
      process.exit(0)`
    for (let round = 0; round < 5; round++) {
      const file = newFile()
      const children = await Promise.all([1, 2, 3].map(() => inProcess(source(file))))
      const results = children.map(async (child) => {
        const [errors, [code]] = await Promise.all([text(child.stderr!), once(child, 'exit')])
        return { code, errors }
      })
      for (const child of children) child.stdin!.write('go')
      expect(await Promise.all(results), `round ${round + 1}`).toEqual(Array(3).fill({ code: 0, errors: '' }))
    }
  })
})
