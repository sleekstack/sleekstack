import { eq, sql } from 'drizzle-orm'
import * as pg from 'drizzle-orm/pg-core'
import * as sqlite from 'drizzle-orm/sqlite-core'
import { Effect } from 'effect'
import { expect, it } from 'vitest'
import { database, Db, drizzleStatement, isPostgres, pgBuilder, sqliteBuilder } from '../index'

for (const url of [':memory:', process.env.TEST_POSTGRES_URL]) {
  it.skipIf(!url)(
    `${url === ':memory:' ? 'SQLite' : 'Postgres'} binds projections and rolls mixed writes back`,
    async () => {
      await Effect.runPromise(
        Effect.gen(function* () {
          const db = yield* Db
          const table = 'builder_notes'
          const p = pg.pgTable(table, { body: pg.text().notNull() })
          const s = sqlite.sqliteTable(table, { body: sqlite.text().notNull() })
          const body = "a' ? $1"
          const value = sql<string>`${body}`.as('boundValue')
          const read = isPostgres(db)
            ? pgBuilder.select({ value }).from(p).where(eq(p.body, body))
            : sqliteBuilder.select({ value }).from(s).where(eq(s.body, body))
          const write = isPostgres(db) ? pgBuilder.insert(p).values({ body }) : sqliteBuilder.insert(s).values({ body })
          yield* db.withTransaction(
            Effect.gen(function* () {
              yield* db`CREATE TEMP TABLE ${db(table)} (body TEXT NOT NULL)`
              const failure = yield* db
                .withTransaction(
                  Effect.gen(function* () {
                    yield* drizzleStatement(db, write)
                    expect(yield* drizzleStatement(db, read)).toEqual([{ boundValue: body }])
                    yield* db`INSERT INTO ${db(table)} VALUES ('raw')`
                    return yield* Effect.fail({ _tag: 'Rollback' } as const)
                  }),
                )
                .pipe(Effect.flip)
              expect(failure).toEqual({ _tag: 'Rollback' })
              expect(yield* db`SELECT * FROM ${db(table)}`).toEqual([])
              yield* db`DROP TABLE ${db(table)}`
            }),
          )
        }).pipe(Effect.provide(database({ url: url! }))),
      )
    },
  )
}
