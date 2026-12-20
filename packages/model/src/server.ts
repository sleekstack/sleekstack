/**
 * @sleekstack/model/server: a Model's Repository, a Service over `Db` that queries its table. Server code only: it
 * loads Kysely.
 */
import { Db, isPostgres, type SqlError } from '@sleekstack/db'
import { type Call, Service } from '@sleekstack/start'
import { type Context, Effect, type Layer, Schema } from 'effect'
import {
  CamelCasePlugin,
  type Compilable,
  type DeleteQueryBuilder,
  type DeleteResult,
  DummyDriver,
  type Insertable,
  type InsertQueryBuilder,
  type InsertResult,
  Kysely,
  type MergeResult,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type Selectable,
  type SelectQueryBuilder,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
  type UnknownRow,
  type Updateable,
  type UpdateQueryBuilder,
  type UpdateResult,
} from 'kysely'
import { asEffects } from './effects.js'
import type { HasFieldCodec, Model, Row } from './index.js'
import { type Models, queryCatalog, RepositoryQuery } from './repository-query.js'

/** A Dialect `Db` connects to. */
export type Dialect = 'pg' | 'sqlite'

// Db owns the connection and the transaction, so a query that runs itself would escape both.
class CompileOnly extends DummyDriver {
  override acquireConnection(): never {
    throw new Error("Compile only: run Kysely queries with the Repository's `run`")
  }
}

// Kysely writes each camelCase name as its snake_case column; `run` names the rows' columns back.
class Names extends CamelCasePlugin {
  row(row: UnknownRow, preserve?: (key: string) => boolean): UnknownRow {
    if (!preserve) return this.mapRow(row)
    return Object.fromEntries(
      Object.entries(row).map(([key, value]) => {
        const name = this.camelCase(key)
        return [name, preserve(key) ? value : this.mapRow({ [key]: value })[name]]
      }),
    )
  }
  readonly identifier = (name: string) => this.snakeCase(name)
}
const names = new Names()

const compiler = (
  adapter: PostgresAdapter | SqliteAdapter,
  Introspector: typeof PostgresIntrospector | typeof SqliteIntrospector,
  queryCompiler: PostgresQueryCompiler | SqliteQueryCompiler,
) =>
  new Kysely<any>({
    dialect: {
      createAdapter: () => adapter,
      createDriver: () => new CompileOnly(),
      createIntrospector: (db) => new Introspector(db),
      createQueryCompiler: () => queryCompiler,
    },
    plugins: [names],
  })

const queryCompilers = { pg: new PostgresQueryCompiler(), sqlite: new SqliteQueryCompiler() }
const builders = {
  pg: compiler(new PostgresAdapter(), PostgresIntrospector, queryCompilers.pg),
  sqlite: compiler(new SqliteAdapter(), SqliteIntrospector, queryCompilers.sqlite),
}

/** What a write without `returning` compiles to: it answers no rows. */
type WriteResult = InsertResult | UpdateResult | DeleteResult | MergeResult

/** The table of `M`, as `DB` names it. */
type Table<M extends Model, DB> = M['table'] & keyof DB & string

/** Equal values for some of `M`'s fields; `null` matches a null column. */
export type Where<M extends Model> = Partial<Selectable<Row<M>>>

/**
 * A Repository of the Model `M`: the default operations on its table, each row decoded into an `M`, and what its
 * own queries are built from (`query`, `run`, `dialect`), over the tables `DB` types. A value or a row the Model's
 * Schemas reject is a defect: the types already rule it out.
 */
export interface Repository<M extends Model, DB = any> {
  /** The Db the queries run through; its current transaction runs every query. */
  readonly db: Db
  readonly model: M
  /** The connected Dialect, for the few SQL fragments that differ. */
  readonly dialect: Dialect
  /** Kysely's query builder for `DB`'s tables by camelCase names, for the connected Dialect. It never executes: use `run`. */
  readonly query: Kysely<DB>
  /** `query.selectFrom` of the Model's table, for an own query of it; a join or an alias names its tables with `query`. */
  selectFrom(): SelectQueryBuilder<DB, Table<M, DB>, {}>
  /** `query.updateTable` of the Model's table, for an update that sets SQL expressions. */
  updateTable(): UpdateQueryBuilder<DB, Table<M, DB>, Table<M, DB>, UpdateResult>
  /** `query.insertInto` of the Model's table, for an insert with `onConflict`. */
  insertInto(): InsertQueryBuilder<DB, Table<M, DB>, InsertResult>
  /** `query.deleteFrom` of the Model's table. */
  deleteFrom(): DeleteQueryBuilder<DB, Table<M, DB>, DeleteResult>
  /**
   * Runs in the Db's current transaction. Direct Model columns use app values; opaque SQL stays Dialect-specific.
   * Result keys are camelCase, but declared JSON values keep their own keys. Writes without `returning` answer no rows.
   */
  run<O>(query: Compilable<O>): Effect.Effect<ReadonlyArray<O extends WriteResult ? never : O>, SqlError>
  all(): Effect.Effect<ReadonlyArray<M['Type']>, SqlError>
  filter(where: Where<M>): Effect.Effect<ReadonlyArray<M['Type']>, SqlError>
  /** The first row matching `where`, or undefined. */
  get(where: Where<M>): Effect.Effect<M['Type'] | undefined, SqlError>
  /** Inserts the row, checked by `M.insert`, and returns it as stored, with the fields the database filled. */
  create(values: Insertable<Row<M>>): Effect.Effect<M['Type'], SqlError>
  /** Sets `values`, checked by `M.update`, on the rows matching `where`, which must name a field. */
  update(where: Where<M>, values: Updateable<Row<M>>): Effect.Effect<void, SqlError>
  /** Deletes the rows matching `where`, which must name a field. */
  delete(where: Where<M>): Effect.Effect<void, SqlError>
}

type Deps = Record<string, Context.Service<any, any>>
type Provided<D extends Deps> = { readonly [K in keyof D]: D[K]['Service'] }
type ResolvedDeps<D> = [NonNullable<D>] extends [never] ? {} : NonNullable<D>
type CodecColumns<T> = 0 extends 1 & T ? never : Extract<T[keyof T], HasFieldCodec>
type ForeignCodecs<DB, M extends Model> = {
  [K in Exclude<keyof DB, M['table']>]: CodecColumns<DB[K]>
}[Exclude<keyof DB, M['table']>]
type RepositoryOptions = { readonly models: Models }
type RepositoryOptionsArg<DB, M extends Model> = [ForeignCodecs<DB, M>] extends [never]
  ? [options?: RepositoryOptions]
  : [options: RepositoryOptions]

/**
 * A Repository as `yield*` gives it: each generator method typed as the Effect it runs. In a Service's or a helper's
 * signature, name it `Context.Service.Shape<typeof Notes>`.
 */
export type Effects<Self> = {
  readonly [K in keyof Self]: Self[K] extends (...args: infer A) => Generator<any, any, any>
    ? (...args: A) => Call<never, ReturnType<Self[K]>>
    : Self[K]
}

/** The base class `Repository<Self, DB>()(model, deps, options)` returns. */
export type RepositoryClass<Self, M extends Model, DB, D extends Deps> = (new (
  provided: Provided<D> & { readonly db: Db },
) => Repository<M, DB> & Provided<D>) &
  Context.Service<Self, Effects<Self>> & {
    readonly Default: Layer.Layer<Self, never, Db | D[keyof D]['Identifier']>
  }

/**
 * A base class for the Repository of `model`, as a `Service` of `@sleekstack/start`: the class is the Tag (`yield*
 * Notes`), `Default` is its Layer over `Db` and `deps`, and a generator method runs as an Effect, typed as one for
 * whoever `yield*`s the Repository. The default `run`, `all`, `filter`, `get`, `create`, `update` and `delete` are
 * generator methods too, typed as the Effects they run; they act on `model`'s table and decode each row into a `model`,
 * and an override may call them with `super`. Own queries are written by camelCase names: of `model`'s table with
 * `this.selectFrom()`, `this.updateTable()`, `this.insertInto()` and `this.deleteFrom()`, and joins and other tables
 * with `this.query` over every table `DB` (a `Database` of the Models) types. Each is compiled for the Db's Dialect and
 * run with `this.run` in its current transaction. Pass `{ models }` as the third factory argument when `DB` has
 * codec-backed fields on other tables. Derived tables and CTEs retain direct column codecs. Set operations require
 * compatible codecs in the same output positions. A Model has one Repository: its table names the Tag.
 *
 * @example
 * ```ts
 * import { type Database, field, Model } from '@sleekstack/model'
 * import { Repository } from '@sleekstack/model/server'
 *
 * class Note extends Model<Note>()('notes', { id: field.id(), createdAt: field.text() }) {}
 * type Tables = Database<{ Note: typeof Note }>
 *
 * export class Notes extends Repository<Notes, Tables>()(Note) {
 *   latest() {
 *     return this.run(this.selectFrom().selectAll().orderBy('createdAt', 'desc').limit(10))
 *   }
 * }
 * // yield* (yield* Notes).get({ id: 1 }), provided by Notes.Default
 * ```
 */
export const Repository =
  <Self, DB = any>() =>
  <M extends Model, const D extends Deps | undefined = undefined>(
    model: M,
    deps?: D,
    ...[options]: RepositoryOptionsArg<DB, M>
  ): RepositoryClass<Self, M, DB, ResolvedDeps<D>> => {
    const catalogs = {
      pg: queryCatalog('pg', model, options?.models, names.identifier),
      sqlite: queryCatalog('sqlite', model, options?.models, names.identifier),
    }
    // shortcut: the table names the Tag, so a second Repository of one Model shares it; key it by class if one is needed.
    const key = `@sleekstack/model/${model.table}`
    const Base = Service<Self>()(key, { ...deps, db: Db }) as unknown as new (provided: object) => { readonly db: Db }
    const decodeRow = Schema.decodeUnknownEffect(model as unknown as Schema.Codec<M['Type']>)
    const decode = (row: unknown) => Effect.orDie(decodeRow(row))
    const decodeAll = (rows: ReadonlyArray<unknown>) => Effect.forEach(rows, decode)
    const check = (schema: Schema.Top, values: object) =>
      Effect.orDie(Schema.decodeUnknownEffect(schema as Schema.Codec<object>, { errors: 'all' })(values))

    const matching = <Q extends { where: (...args: any) => Q }>(q: Q, where: object, required: boolean): Q => {
      const entries = Object.entries(where)
      // An empty or undefined filter would match every row.
      if (required && !entries.length) throw new Error(`${model.table}: an update or delete needs a filter`)
      return entries.reduce((q, [name, value]) => {
        if (value === undefined) throw new Error(`${model.table}.${name}: a filter value is undefined`)
        return value === null ? q.where(name, 'is', null) : q.where(name, '=', value)
      }, q)
    }

    class Repository extends Base {
      readonly model = model
      readonly dialect: Dialect = isPostgres(this.db) ? 'pg' : 'sqlite'
      readonly query = builders[this.dialect]

      selectFrom() {
        return this.query.selectFrom(model.table)
      }
      updateTable() {
        return this.query.updateTable(model.table)
      }
      insertInto() {
        return this.query.insertInto(model.table)
      }
      deleteFrom() {
        return this.query.deleteFrom(model.table)
      }

      *run(query: Compilable<unknown>) {
        let compiled = query.compile()
        const catalog = catalogs[this.dialect]
        const kind = compiled.query.kind
        if (kind === 'RawNode' || (!catalog.aware && !(kind === 'InsertQueryNode' && this.dialect === 'sqlite'))) {
          return (yield* this.db.unsafe<UnknownRow>(compiled.sql, compiled.parameters)).map((row) => names.row(row))
        }
        const adapt = new RepositoryQuery(this.dialect, catalog)
        const node = adapt.prepare(compiled.query)
        if (adapt.changedBindings) compiled = queryCompilers[this.dialect].compileQuery(node, compiled.queryId)
        return (yield* this.db.unsafe<UnknownRow>(compiled.sql, compiled.parameters)).map((row) =>
          names.row(adapt.decode(row), adapt.preserveKeys),
        )
      }

      private *rows(where: object, one = false) {
        const rows = matching(this.selectFrom().selectAll(), where, false)
        return yield* this.run(one ? rows.limit(1) : rows)
      }

      *all() {
        return yield* decodeAll(yield* this.rows({}))
      }
      *filter(where: object) {
        return yield* decodeAll(yield* this.rows(where))
      }
      *get(where: object) {
        const [row] = yield* this.rows(where, true)
        return row === undefined ? undefined : yield* decode(row)
      }
      *create(values: object) {
        const row = yield* check(model.insert, values)
        const insert = this.insertInto()
        const [stored] = yield* this.run(
          (Object.keys(row).length ? insert.values(row) : insert.defaultValues()).returningAll(),
        )
        return yield* decode(stored)
      }
      *update(where: object, values: object) {
        const row = yield* check(model.update, values)
        yield* this.run(matching(this.updateTable().set(row), where, true))
      }
      *delete(where: object) {
        yield* this.run(matching(this.deleteFrom(), where, true))
      }
    }
    // The defaults run as Effects on the prototype, so an override's `super` call gets the Effect.
    asEffects(Repository.prototype, Base.prototype, key)
    return Repository as never
  }
