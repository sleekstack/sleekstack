import { Effect, Exit } from 'effect'
import { describe, expect, it } from 'vitest'
import {
  Db,
  database,
  dropAllTables,
  slugify,
  idColumn,
  sqlite,
  transaction,
  unique,
  UniqueViolation,
  uniqueSlug,
} from '../index'

const setup = Effect.flatMap(
  Db,
  (sql) =>
    sql`CREATE TABLE posts (id ${sql.unsafe(idColumn(sql))}, slug TEXT NOT NULL UNIQUE, a TEXT, b TEXT, UNIQUE (a, b))`,
)

const cases = (run: <A, E>(effect: Effect.Effect<A, E, Db>) => Promise<A>) => {
  it('fails a unique violation as UniqueViolation with its table and column', async () => {
    const exit = await run(
      Effect.gen(function* () {
        const sql = yield* Db
        const insert = (slug: string) => sql`INSERT INTO posts (slug) VALUES (${slug})`
        yield* unique(insert('x'))
        return yield* Effect.exit(transaction(sql)(unique(insert('x'))))
      }),
    )
    expect(exit).toEqual(Exit.fail(new UniqueViolation({ table: 'posts', column: 'slug' })))
  })

  it('names every column of a composite index', async () => {
    const exit = await run(
      Effect.gen(function* () {
        const sql = yield* Db
        const insert = (slug: string) => sql`INSERT INTO posts (slug, a, b) VALUES (${slug}, 'p', 'q')`
        yield* unique(insert('y'))
        return yield* Effect.exit(unique(insert('z')))
      }),
    )
    expect(exit).toEqual(Exit.fail(new UniqueViolation({ table: 'posts', column: 'a, b' })))
  })

  it('turns any other SQL failure into a defect', async () => {
    const exits = await run(
      Effect.flatMap(Db, (sql) =>
        Effect.all([
          Effect.exit(unique(sql`SELECT * FROM missing`)),
          Effect.exit(transaction(sql)(sql`SELECT * FROM missing`)),
        ]),
      ),
    )
    for (const exit of exits)
      expect(Exit.isFailure(exit) && exit.cause.reasons.every((r) => r._tag === 'Die')).toBe(true)
  })

  it('takes the first free slug, skipping reserved ones, inside an open transaction', async () => {
    const slugs = await run(
      Effect.gen(function* () {
        const sql = yield* Db
        const write = (slug: string) => sql`INSERT INTO posts (slug) VALUES (${slug})`
        return yield* transaction(sql)(
          Effect.gen(function* () {
            const [a] = yield* uniqueSlug(sql, slugify('Héllo World'), write)
            const [b] = yield* uniqueSlug(sql, slugify('hello world'), write)
            const [c] = yield* uniqueSlug(sql, slugify('Feed'), write, { reserved: new Set(['feed']) })
            return [a, b, c]
          }),
        )
      }),
    )
    expect(slugs).toEqual(['hello-world', 'hello-world-2', 'feed-2'])
  })
}

describe('unique on SQLite', () => {
  cases((effect) =>
    Effect.runPromise(Effect.provide(effect, sqlite({ filename: ':memory:', migrations: { '0001_posts': setup } }))),
  )
})

// A Postgres server for this test, such as CI's service: `TEST_POSTGRES_URL=postgres://postgres@localhost:5432/postgres`.
const url = process.env.TEST_POSTGRES_URL

describe.skipIf(!url)('unique on Postgres', () => {
  cases(async (effect) => {
    await Effect.runPromise(Effect.provide(dropAllTables, database({ url: url! })))
    return Effect.runPromise(Effect.provide(effect, database({ url: url!, migrations: { '0001_posts': setup } })))
  })
})

describe('slugify', () => {
  it('keeps lower case ASCII words and falls back when nothing is left', () => {
    expect([slugify('  Ça va? Très bien!  '), slugify('!!!', 'article')]).toEqual(['ca-va-tres-bien', 'article'])
  })
})
