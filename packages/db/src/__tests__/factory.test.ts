import { Effect, Schema } from 'effect'
import { describe, expect, it } from 'vitest'
import { Db, dropAllTables, factory, migrationsFrom, seed, sqlite } from '../index'

const run = <A, E>(effect: Effect.Effect<A, E, Db>) =>
  Effect.runPromise(
    Effect.provide(
      effect,
      sqlite({
        filename: ':memory:',
        migrations: { '0001_users': Effect.flatMap(Db, (sql) => sql`CREATE TABLE users (name TEXT UNIQUE, age INT)`) },
      }),
    ),
  )

const User = Schema.Struct({ name: Schema.String, age: Schema.Int.check(Schema.isGreaterThan(0)) })
const users = () =>
  factory({
    schema: User,
    defaults: (n) => ({ name: `user${n}`, age: 30 }),
    create: (user) => Effect.flatMap(Db, (sql) => Effect.as(sql`INSERT INTO users ${sql.insert(user)}`, user)),
  })

describe('factory', () => {
  it('numbers the defaults, applies overrides and checks them against the schema', () => {
    const f = users()
    expect([f.make(), f.make({ age: 7 })]).toEqual([
      { name: 'user1', age: 30 },
      { name: 'user2', age: 7 },
    ])
    expect(() => f.make({ age: -1 })).toThrow(/greater than 0/)
  })

  it('creates one or many records through its create', async () => {
    const f = users()
    const rows = await run(
      Effect.gen(function* () {
        yield* f.create({ name: 'ann' })
        yield* f.createMany(2, (i) => ({ age: 40 + i }))
        return yield* Effect.flatMap(Db, (sql) => sql`SELECT name, age FROM users ORDER BY rowid`)
      }),
    )
    expect(rows).toEqual([
      { name: 'ann', age: 30 },
      { name: 'user2', age: 40 },
      { name: 'user3', age: 41 },
    ])
  })
})

describe('seed', () => {
  it('runs each seeder once per database, in id order, and rolls back one that fails', async () => {
    const insert = (name: string) => Effect.flatMap(Db, (sql) => sql`INSERT INTO users ${sql.insert({ name, age: 1 })}`)
    const result = await run(
      Effect.gen(function* () {
        const first = yield* seed({ '0002_b': insert('b'), '0001_a': insert('a') })
        const again = yield* seed({ '0001_a': insert('a'), '0002_b': insert('b') })
        const failed = yield* Effect.flip(seed({ '0003_bad': Effect.andThen(insert('c'), Effect.fail('boom')) }))
        const names = yield* Effect.flatMap(Db, (sql) => sql<{ name: string }>`SELECT name FROM users ORDER BY rowid`)
        return [first, again, failed, names.map((r) => r.name)]
      }),
    )
    expect(result).toEqual([['0001_a', '0002_b'], [], 'boom', ['a', 'b']])
  })
})

describe('migrationsFrom and dropAllTables', () => {
  it('keys migrations by file name, and drops every table', async () => {
    const one = Effect.void
    expect(migrationsFrom({ './migrations/0001_init.ts': one, '/x/0002_more.js': one })).toEqual({
      '0001_init': one,
      '0002_more': one,
    })
    const left = await run(
      Effect.gen(function* () {
        yield* seed({ '0001_a': Effect.void })
        yield* dropAllTables
        return yield* Effect.flatMap(Db, (sql) => sql`SELECT name FROM sqlite_master WHERE type = 'table'`)
      }),
    )
    expect(left).toEqual([])
  })
})
