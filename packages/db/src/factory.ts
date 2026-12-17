import { Clock, Effect, Schema } from 'effect'
import { Db, type Effectful, type EffectOf, effectOf, type SqlError } from './sqlite.js'

/** Builds records of one kind for tests and seeds: valid defaults, numbered so each is unique, with overrides. */
export interface Factory<A, B, E, R> {
  /** The next record's values: the defaults for the next number, with `overrides`, checked against the schema. */
  readonly make: (overrides?: Partial<A>) => A
  /** Makes the next record and creates it. */
  readonly create: (overrides?: Partial<A>) => Effect.Effect<B, E, R>
  /** Creates `count` records, one after another; `overrides` may depend on the record's index. */
  readonly createMany: (
    count: number,
    overrides?: Partial<A> | ((index: number) => Partial<A>),
  ) => Effect.Effect<ReadonlyArray<B>, E, R>
}

/** The options of `factory`. */
export interface FactoryOptions<A, I, B, E, R> {
  /** What a record's values must satisfy, such as the input Schema of the service that creates one. */
  readonly schema: Schema.Codec<A, I>
  /** The values of record number `n` (1, 2, ...): use `n` in what must be unique. */
  readonly defaults: (n: number) => A
  /** Creates a record from its values: usually the app's own service method, so a record is made as users make it. */
  readonly create: (values: A) => Effect.Effect<B, E, R>
}

/**
 * A `Factory`: `make` gives values, `create` passes them to `options.create`. Values that fail the schema throw, since a
 * factory's mistake is the test's bug.
 */
export const factory = <A, I, B, E, R>(options: FactoryOptions<A, I, B, E, R>): Factory<A, B, E, R> => {
  const validate = Schema.decodeSync(Schema.toType(options.schema))
  let n = 0
  const make = (overrides: Partial<A> = {}) => validate({ ...options.defaults(++n), ...overrides })
  const create = (overrides?: Partial<A>) => Effect.suspend(() => options.create(make(overrides)))
  return {
    make,
    create,
    createMany: (count, overrides) =>
      Effect.forEach(
        Array.from({ length: count }, (_, i) => i),
        (i) => create(typeof overrides === 'function' ? overrides(i) : overrides),
      ),
  }
}

/** A seeder: an Effect that writes data, or a `function*` that yields such Effects, run once per database. */
export type Seeder<E = unknown, R = never> = Effectful<void, E, R>

/**
 * Runs the `seeders` by `<id>_<name>` (`0001_demo`) not yet run on this database, in id order, each in a transaction:
 * the ids that ran. The ids run are kept in the `sleek_seeds` table, so a seeder runs once, like a migration.
 */
export const seed = <S extends Readonly<Record<string, Seeder<unknown, any>>>>(
  seeders: S,
): Effect.Effect<
  ReadonlyArray<string>,
  Effect.Error<EffectOf<S[keyof S]>> | SqlError,
  Db | Effect.Services<EffectOf<S[keyof S]>>
> =>
  // `S` is opaque here: its errors and services are only the declared type's.
  Effect.gen(function* (): Effect.fn.Return<ReadonlyArray<string>, any, any> {
    const sql = yield* Db
    yield* sql`CREATE TABLE IF NOT EXISTS sleek_seeds (id TEXT PRIMARY KEY, ran_at TEXT NOT NULL)`
    const done = new Set((yield* sql<{ id: string }>`SELECT id FROM sleek_seeds`).map((r) => r.id))
    const ran: string[] = []
    for (const id of Object.keys(seeders).sort()) {
      if (done.has(id)) continue
      const at = new Date(yield* Clock.currentTimeMillis).toISOString()
      yield* sql.withTransaction(
        Effect.andThen(
          effectOf<void, unknown, any>(seeders[id]!),
          sql`INSERT INTO sleek_seeds ${sql.insert({ id, ran_at: at })}`,
        ),
      )
      ran.push(id)
    }
    return ran
  })
