import { Effect } from 'effect'
import { Db, effectOf, type Migration, type SqlError } from './sqlite.js'

const keyOf = (file: string) => file.replace(/^.*\//, '').replace(/\.[^.]+$/, '')
const idOf = (key: string) => Number.parseInt(key, 10)

/**
 * The `down` exports of the Migration files `modules`, keyed like `migrationsFrom`: pass it Vite's
 * `import.meta.glob('./migrations/*.ts', { eager: true })`. A file without one is left out.
 */
export const downsFrom = (
  modules: Readonly<Record<string, { readonly down?: Migration }>>,
): Record<string, Migration> =>
  Object.fromEntries(
    Object.entries(modules).flatMap(([file, { down }]) => (down === undefined ? [] : [[keyOf(file), down]])),
  )

// The Migrator's table; a database that never ran a Migration has none.
const appliedIds = Effect.gen(function* () {
  const db = yield* Db
  const rows = yield* db<{ migration_id: number }>`SELECT migration_id FROM effect_sql_migrations`.pipe(
    Effect.catchTag('SqlError', () => Effect.succeed([])),
  )
  return new Set(rows.map((row) => Number(row.migration_id)))
})

/** Each of `migrations`, in id order, and whether the database has run it. */
export const migrationStatus = (
  migrations: Readonly<Record<string, Migration>>,
): Effect.Effect<ReadonlyArray<{ readonly id: string; readonly applied: boolean }>, never, Db> =>
  Effect.map(appliedIds, (applied) =>
    Object.keys(migrations)
      .sort((a, b) => idOf(a) - idOf(b))
      .map((id) => ({ id, applied: applied.has(idOf(id)) })),
  )

/**
 * Rolls back the last Migration the database ran: its `down` from `downs` and the removal of its record, in one
 * transaction. Answers its id, or undefined when none has run. A Migration without `down` fails and changes nothing.
 */
export const rollback = (
  migrations: Readonly<Record<string, Migration>>,
  downs: Readonly<Record<string, Migration>>,
): Effect.Effect<string | undefined, SqlError | Error, Db> =>
  Effect.gen(function* () {
    const db = yield* Db
    const applied = yield* appliedIds
    if (!applied.size) return undefined
    const last = Math.max(...applied)
    const id = Object.keys(migrations).find((key) => idOf(key) === last) ?? String(last)
    const down = downs[id]
    if (!down) return yield* Effect.fail(new Error(`${id} has no down Migration`))
    yield* db.withTransaction(
      Effect.andThen(effectOf(down), db`DELETE FROM effect_sql_migrations WHERE migration_id = ${last}`),
    )
    return id
  }) as Effect.Effect<string | undefined, SqlError | Error, Db>
