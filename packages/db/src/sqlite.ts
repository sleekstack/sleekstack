import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'
import { Effect, Layer, Scope, Semaphore, Stream } from 'effect'
import * as Reactivity from 'effect/reactivity/Reactivity'
import { Migrator, SqlClient, Statement } from 'effect/sql'
import type { Connection } from 'effect/sql/SqlConnection'
import { classifySqliteError, SqlError as SqlErrorClass } from 'effect/sql/SqlError'

/** The Tag of the app's database: `effect/sql`'s `SqlClient`. A service declares it as a dependency and writes SQL. */
export const Db = SqlClient.SqlClient
export type Db = SqlClient.SqlClient

/** A failed query; its `reason` classifies it (`UniqueViolation`), and `reason.cause` is what the driver threw. */
export type SqlError = SqlErrorClass

/** A piece of SQL to put inside another query: a `sql` template, or one of its helpers such as `sql.and([...])`. */
export type Fragment = Statement.Fragment

/** A migration: an Effect over the database, or a `function*` that yields Effects over it, run once. */
export type Migration = Effectful<void, unknown, Db>

/** An Effect, or a `function*` that yields Effects and returns `A`. */
export type Effectful<A, E, R> = Effect.Effect<A, E, R> | (() => Effect.fn.Return<A, E, R>)

/** The Effect an `Effectful` runs as: a `function*`'s `E` and `R` are read from what it yields. */
export type EffectOf<T> =
  T extends Effect.Effect<any, any, any>
    ? T
    : T extends () => Generator<infer Y, infer A, any>
      ? Effect.Effect<
          A,
          Y extends Effect.Effect<any, infer E, any> ? E : never,
          Y extends Effect.Effect<any, any, infer R> ? R : never
        >
      : never

/** `e` as an Effect: a `function*` runs as `Effect.gen` runs it. A Tag is a function and an Effect, so it is asked first. */
export const effectOf = <A, E, R>(e: Effectful<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.isEffect(e) ? e : Effect.gen(e)

/** Whether a Db Layer runs its Migrations when built: not when `SLEEK_DB_MIGRATE` is `false`, as for `db:status`. */
export const migratesOnBuild = (): boolean => process.env.SLEEK_DB_MIGRATE !== 'false'

/** The Migrator's loader over `migrations`. */
export const migrationLoader = (migrations: Readonly<Record<string, Migration>>) =>
  Migrator.fromRecord(Object.fromEntries(Object.entries(migrations).map(([id, m]) => [id, effectOf(m)])))

/** The options of `sqlite`. */
export interface SqliteOptions {
  /** The database file, its directory created if missing; `:memory:` for one that lasts as long as the Layer. */
  readonly filename: string
  /**
   * The migrations by `<id>_<name>` (`0001_init`): each runs once, in id order, when the Layer is built. The ids run
   * are kept in the database's `effect_sql_migrations` table.
   */
  readonly migrations?: Readonly<Record<string, Migration>>
}

// shortcut: a full cache is cleared rather than evicted one by one; fine for an app's fixed set of statements.
const CACHE_SIZE = 500

/** node:sqlite binds no boolean or undefined: SQLite stores booleans as 0 and 1, and a missing value is NULL. */
const bind = (params: ReadonlyArray<unknown>) =>
  params.map((p) => (typeof p === 'boolean' ? Number(p) : p === undefined ? null : p)) as SQLInputValue[]

const failed = (message: string) => (cause: unknown) => {
  // node:sqlite names the SQLite result code `errcode`; the classifier reads `errno`.
  if (cause instanceof Error && 'errcode' in cause) Object.assign(cause, { errno: cause.errcode })
  const detail = cause instanceof Error ? `: ${cause.message}` : ''
  return new SqlErrorClass({ reason: classifySqliteError(cause, { message: message + detail }) })
}

/**
 * A `SqlClient` over one `node:sqlite` connection to `filename`, with foreign keys on, closed with the scope. One query
 * runs at a time, and a transaction holds the connection until it ends. Another process's write is waited for up to
 * five seconds.
 */
export const makeSqlite = (
  filename: string,
): Effect.Effect<SqlClient.SqlClient, SqlError, Scope.Scope | Reactivity.Reactivity> =>
  Effect.gen(function* () {
    const db = yield* Effect.acquireRelease(
      Effect.try({
        try: () => {
          if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true })
          const db = new DatabaseSync(filename)
          // shortcut: a wait for another process's write blocks this whole process, until a driver runs off its thread.
          db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON')
          return db
        },
        catch: failed(`Failed to open the database ${filename}`),
      }),
      (db) => Effect.sync(() => db.close()),
    )
    const cache = new Map<string, StatementSync>()
    const prepared = (sql: string) => {
      let statement = cache.get(sql)
      if (!statement) {
        if (cache.size >= CACHE_SIZE) cache.clear()
        statement = db.prepare(sql)
        cache.set(sql, statement)
      }
      return statement
    }
    /** A reading statement's rows, or a write's `{ changes, lastInsertRowid }` when `raw`. */
    const run = (statement: () => StatementSync, params: ReadonlyArray<unknown>, raw = false) =>
      Effect.try({
        try: (): ReadonlyArray<any> => {
          const s = statement()
          if (s.columns().length) return s.all(...bind(params))
          const result = s.run(...bind(params))
          return raw ? (result as unknown as ReadonlyArray<any>) : []
        },
        catch: failed('Failed to execute statement'),
      })
    /** A statement's rows as arrays of column values. */
    const values = (statement: () => StatementSync, params: ReadonlyArray<unknown>) =>
      Effect.try({
        try: () => {
          const s = statement()
          if (!s.columns().length) {
            s.run(...bind(params))
            return []
          }
          s.setReturnArrays(true)
          try {
            return s.all(...bind(params)) as unknown as ReadonlyArray<ReadonlyArray<unknown>>
          } finally {
            s.setReturnArrays(false)
          }
        },
        catch: failed('Failed to execute statement'),
      })
    const connection: Connection = {
      execute: (sql, params, transformRows) =>
        Effect.map(
          run(() => prepared(sql), params),
          (rows) => (transformRows ? transformRows(rows) : rows),
        ),
      executeRaw: (sql, params) => run(() => prepared(sql), params, true),
      executeValues: (sql, params) => values(() => prepared(sql), params),
      executeValuesUnprepared: (sql, params) => values(() => db.prepare(sql), params),
      executeUnprepared: (sql, params, transformRows) =>
        Effect.map(
          run(() => db.prepare(sql), params),
          (rows) => (transformRows ? transformRows(rows) : rows),
        ),
      executeStream: (sql, params, transformRows) =>
        Stream.fromIterableEffect(
          Effect.map(
            run(() => prepared(sql), params),
            (rows) => (transformRows ? transformRows(rows) : rows),
          ),
        ),
    }
    const semaphore = yield* Semaphore.make(1)
    return yield* SqlClient.make({
      acquirer: semaphore.withPermits(1)(Effect.succeed(connection)),
      // A transaction takes the one permit until its scope closes, so no other query runs inside it.
      transactionAcquirer: Effect.uninterruptibleMask((restore) =>
        Effect.as(
          Effect.andThen(
            restore(semaphore.take(1)),
            Effect.tap(Effect.scope, (scope) => Scope.addFinalizer(scope, semaphore.release(1))),
          ),
          connection,
        ),
      ),
      // SQLite never waits for a lock a transaction asks for after it has read, so each takes the write lock first.
      beginTransaction: 'BEGIN IMMEDIATE',
      onCommitFailure: (conn) =>
        db.isTransaction ? Effect.asVoid(conn.executeUnprepared('ROLLBACK', [], undefined)) : Effect.void,
      compiler: Statement.makeCompilerSqlite(),
      driver: 'sqlite',
      spanAttributes: [['db.system.name', 'sqlite']],
    })
  })

/**
 * The app's SQLite database as a Layer of `Db`: the file opened with Node's built-in `node:sqlite`, and its
 * `migrations` run before the Layer is built. A Layer File exports it as its default.
 */
export const sqlite = (options: SqliteOptions): Layer.Layer<Db, SqlError | Migrator.MigrationError> =>
  Layer.effect(
    Db,
    Effect.gen(function* () {
      const client = yield* makeSqlite(options.filename)
      if (options.migrations && migratesOnBuild())
        yield* Migrator.make({})({ loader: migrationLoader(options.migrations) }).pipe(
          Effect.provideService(Db, client),
        )
      return client
    }),
  ).pipe(Layer.provide(Reactivity.layer))

/**
 * The migrations in `modules`, keyed by file name without its extension (`0003_add_tags`): pass it Vite's
 * `import.meta.glob('./migrations/*.ts', { eager: true, import: 'default' })`, where each file default-exports one.
 */
export const migrationsFrom = (modules: Readonly<Record<string, Migration>>): Record<string, Migration> =>
  Object.fromEntries(
    Object.entries(modules).map(([file, migration]) => [file.replace(/^.*\//, '').replace(/\.[^.]+$/, ''), migration]),
  )

/**
 * Drops every table of the database (SQLite or Postgres), the migrations table included, so the next build of the Layer
 * migrates from nothing: `sleekstack db:fresh`.
 */
export const dropAllTables: Effect.Effect<void, SqlError, Db> = Effect.gen(function* () {
  const sql = yield* Db
  yield* sql.onDialectOrElse({
    pg: () =>
      Effect.flatMap(
        sql<{ name: string }>`SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema()`,
        (tables) =>
          Effect.forEach(tables, ({ name }) => sql`DROP TABLE IF EXISTS ${sql(name)} CASCADE`, { discard: true }),
      ),
    orElse: () =>
      Effect.gen(function* () {
        const tables = yield* sql<{
          name: string
        }>`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`
        yield* sql`PRAGMA foreign_keys = OFF`
        for (const { name } of tables) yield* sql`DROP TABLE IF EXISTS ${sql(name)}`
        yield* sql`PRAGMA foreign_keys = ON`
      }),
  })
})
