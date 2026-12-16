import { drizzle as pg } from 'drizzle-orm/pg-proxy'
import { drizzle as sqlite } from 'drizzle-orm/sqlite-proxy'
import type { Db } from './sqlite.js'

const denyExecution = async (): Promise<never> => {
  throw new Error('Compile only: use drizzleStatement with the current Db')
}

/** Postgres statement builder, without a connection. */
export const pgBuilder = pg(denyExecution)
/** SQLite statement builder, without a connection. */
export const sqliteBuilder = sqlite(denyExecution)

/** Execute compiled SQL in the current Db transaction. Row keys are SQL names, not Drizzle projection keys. */
export function drizzleStatement<Row extends object = Record<string, unknown>>(
  db: Db,
  statement: { toSQL(): { sql: string; params: unknown[] } },
) {
  const { sql, params } = statement.toSQL()
  return db.unsafe<Row>(sql, params)
}
