import { database } from '@sleekstack/db'
import { Effect } from 'effect'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Db } from '../modules/shared/services/db'

/** Runs `effect` on the database at `url`, with no Migration. */
export const runOn =
  (url: string) =>
  <A, E>(effect: Effect.Effect<A, E, Db>) =>
    Effect.runPromise(effect.pipe(Effect.provide(database({ url }))))

/**
 * Runs `scenario` on a database of its own: a temporary SQLite file without `url`, else a new schema of the disposable
 * Postgres database at `url`, dropped afterwards, so upgrade tests can start from an early Migration.
 */
export const isolatedDatabase = async <A>(
  url: string | undefined,
  scenario: (url: string) => Promise<A>,
): Promise<A> => {
  if (url === undefined) {
    const dir = await mkdtemp(join(tmpdir(), 'conduit-upgrade-'))
    try {
      return await scenario(join(dir, 'conduit.db'))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  const scoped = new URL(url)
  if (!['postgres:', 'postgresql:'].includes(scoped.protocol))
    throw new Error('CONDUIT_FIELD_TEST_POSTGRES_URL must point to a disposable Postgres database')
  const schema = `upgrade_${randomUUID().replaceAll('-', '')}`
  scoped.searchParams.set('options', `-c search_path=${schema} -c timezone=America/Los_Angeles`)
  const admin = runOn(url)
  await admin(Effect.flatMap(Db, (db) => db`CREATE SCHEMA ${db(schema)}`))
  try {
    return await scenario(scoped.href)
  } finally {
    await admin(Effect.flatMap(Db, (db) => db`DROP SCHEMA ${db(schema)} CASCADE`))
  }
}
