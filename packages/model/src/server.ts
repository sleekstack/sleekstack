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
  sql,
} from 'kysely'
import { asEffects } from './effects.js'
import type { Field, HasFieldCodec, Model, ModelStatics, Row } from './index.js'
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

type FieldName<M extends Model> = keyof M['columns'] & string
type Kind<M extends Model, K extends FieldName<M>> = M['columns'][K]['column']['type']
type Value<M extends Model, K extends FieldName<M>> = Selectable<Row<M>>[K & keyof Selectable<Row<M>>]

/** Conditions on one field; every given key applies. `null` is only equal or not equal to null. */
export type Condition<V> = {
  readonly eq?: V
  readonly ne?: V
  readonly in?: ReadonlyArray<NonNullable<V>>
  readonly notIn?: ReadonlyArray<NonNullable<V>>
}
/** A Condition on a text, number or datetime field, which also compares by order. */
export type OrderedCondition<V> = Condition<V> & {
  /** For a text field: holds this text anywhere, compared without case (ASCII letters on SQLite). */
  readonly contains?: NonNullable<V> extends string ? string : never
  readonly lt?: NonNullable<V>
  readonly lte?: NonNullable<V>
  readonly gt?: NonNullable<V>
  readonly gte?: NonNullable<V>
}

/**
 * Some of `M`'s fields, each an equal value (`null` matches a null column) or a {@link Condition}. A JSON field takes an
 * equal value only, and a boolean field no ordering comparison.
 */
export type Where<M extends Model> = {
  readonly [K in FieldName<M>]?: Kind<M, K> extends 'json'
    ? Value<M, K>
    : Value<M, K> | (Kind<M, K> extends 'boolean' ? Condition<Value<M, K>> : OrderedCondition<Value<M, K>>)
}

/** A field a read may order by: any but a JSON field. */
export type OrderField<M extends Model> = {
  [K in FieldName<M>]: Kind<M, K> extends 'json' ? never : K
}[FieldName<M>]

/**
 * How a Model's rows relate to another table's, declared on its Repository (`{ relations }`), which loads them. A
 * Repository, not the Model class, holds them: two Model classes cannot name each other in their own declarations.
 */

/** A Model class as a relation names it: the Schema of the related rows, with their table. */
type Target = Schema.Top & ModelStatics

/** This row's `foreignKey` points at one row of `target` (or none, when it is null). */
export interface One<T extends Target = Target> {
  readonly kind: 'one'
  readonly target: () => T
  readonly foreignKey: string
}
/** Rows of `target` whose `foreignKey` points at this row. */
export interface Many<T extends Target = Target> {
  readonly kind: 'many'
  readonly target: () => T
  readonly foreignKey: string
}
/** Rows of `target` that rows of the join table `join` link to this row: `from` points here, `to` at the target. */
export interface Through<T extends Target = Target> {
  readonly kind: 'through'
  readonly join: () => Target
  readonly from: string
  readonly to: string
  readonly target: () => T
}
/** One of a Repository's relations. */
export type Relation = One | Many | Through
/** A Repository's relations, by name. */
export type Relations = Readonly<Record<string, Relation>>

/** A relation to the one row of `target` this row's `foreignKey` points at. `target` is a function, so two Models may point at each other. */
export const one = <T extends Target>(target: () => T, foreignKey: string): One<T> => ({
  kind: 'one',
  target,
  foreignKey,
})
/** A relation to the rows of `target` whose `foreignKey` points at this row. */
export const many = <T extends Target>(target: () => T, foreignKey: string): Many<T> => ({
  kind: 'many',
  target,
  foreignKey,
})
/** A relation to the rows of `target` linked through the join table `join`: `from` points here and `to` at the target. */
export const through = <T extends Target>(
  join: () => Target,
  from: string,
  to: string,
  target: () => T,
): Through<T> => ({ kind: 'through', join, from, to, target })

/** What loading `relation` adds to a row: the related instance or null, or the related instances. */
export type Related<R extends Relation> =
  R extends One<infer T>
    ? T['Type'] | null
    : R extends Many<infer T> | Through<infer T>
      ? ReadonlyArray<T['Type']>
      : never

/** A row with the relations `W` of `R` loaded onto it. */
export type WithRelations<R extends Relations, W extends keyof R, Row> = [W] extends [never]
  ? Row
  : Row & { readonly [K in W]: Related<R[K]> }

/** How a read orders and pages its rows. An ordered read ends with the primary key, so equal values keep one order. */
export interface ReadOptions<M extends Model> {
  readonly orderBy?: ReadonlyArray<readonly [OrderField<M>, 'asc' | 'desc']>
  /** At most this many rows, a positive integer. */
  readonly limit?: number
  /** Skips this many rows, a non-negative integer. */
  readonly offset?: number
}

/** An integer field `increment` may add to: not the identity key or a foreign key. */
export type CountField<M extends Model> = {
  [K in FieldName<M>]: M['columns'][K]['column'] extends { readonly identity: true } | { readonly references: object }
    ? never
    : Kind<M, K> extends 'json' | 'boolean' | 'datetime'
      ? never
      : NonNullable<Value<M, K>> extends number
        ? K
        : never
}[FieldName<M>]

/** Each Dialect's limit on the parameters of one statement; node:sqlite's SQLite 3.50 was measured. */
const parameterLimit = { pg: 65_535, sqlite: 32_766 } as const
const operators = {
  eq: '=',
  ne: '<>',
  lt: '<',
  lte: '<=',
  gt: '>',
  gte: '>=',
  in: 'in',
  notIn: 'not in',
  contains: 'like',
} as const
type Operator = keyof typeof operators
type Term = readonly [field: string, operator: Operator, value: unknown]

/**
 * A Repository of the Model `M`: the default operations on its table, each row decoded into an `M`, and what its
 * own queries are built from (`query`, `run`, `dialect`), over the tables `DB` types. A value or a row the Model's
 * Schemas reject is a defect: the types already rule it out.
 */
export interface Repository<M extends Model, DB = any, R extends Relations = {}> {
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
  /** Every row; `with` loads the named relations, one query each. */
  all<const W extends keyof R & string = never>(
    options?: ReadOptions<M> & { readonly with?: ReadonlyArray<W> },
  ): Effect.Effect<ReadonlyArray<WithRelations<R, W, M['Type']>>, SqlError>
  filter<const W extends keyof R & string = never>(
    where: Where<M>,
    options?: ReadOptions<M> & { readonly with?: ReadonlyArray<W> },
  ): Effect.Effect<ReadonlyArray<WithRelations<R, W, M['Type']>>, SqlError>
  /** The first row matching `where`, or undefined. */
  get<const W extends keyof R & string = never>(
    where: Where<M>,
    options?: { readonly with?: ReadonlyArray<W> },
  ): Effect.Effect<WithRelations<R, W, M['Type']> | undefined, SqlError>
  /**
   * Saves `values` as the rows the `through` relation `name` links to `owner`, by the target's unique field `by`: each
   * value is checked by the target Model's insert Schema, the new ones are stored, and the owner's links become exactly
   * these, all in one transaction (a savepoint inside the caller's). A value the Schema refuses is a defect before SQL.
   */
  relate<const W extends keyof R & string>(
    owner: Readonly<Record<string, unknown>>,
    name: W,
    values: ReadonlyArray<unknown>,
    options: { readonly by: string },
  ): Effect.Effect<void, SqlError>
  /**
   * `rows` (from a default read or an own query) with the relations `names` of `M` loaded onto them, in one query per
   * relation whatever the number of rows: a `one` relation gives the related row or null, `many` and `through` the
   * related rows by their primary key. Each row keeps its class.
   */
  load<Row extends object, const W extends keyof R & string>(
    rows: ReadonlyArray<Row>,
    names: ReadonlyArray<W>,
  ): Effect.Effect<Array<WithRelations<R, W, Row>>, SqlError>
  /** The number of rows matching `where`, in one query. */
  count(where?: Where<M>): Effect.Effect<number, SqlError>
  /** Inserts the row, checked by `M.insert`, and returns it as stored, with the fields the database filled. */
  create(values: Insertable<Row<M>>): Effect.Effect<M['Type'], SqlError>
  /** As `create`, but a row that conflicts with the primary key or a unique field is left out: then undefined. */
  create(
    values: Insertable<Row<M>>,
    options: { readonly onConflict: 'ignore' },
  ): Effect.Effect<M['Type'] | undefined, SqlError>
  /**
   * Inserts `rows`, each checked by `M.insert`, in as few statements as each Dialect's parameter limit allows, all or
   * none of them. With `onConflict: 'ignore'`, a row that conflicts is left out. Returns the inserted rows, in no
   * promised order.
   */
  createMany(
    rows: ReadonlyArray<Insertable<Row<M>>>,
    options?: { readonly onConflict?: 'ignore' },
  ): Effect.Effect<ReadonlyArray<M['Type']>, SqlError>
  /**
   * Inserts the row, checked by `M.insert`, or, when it conflicts on `conflict` (the primary key's fields, one unique
   * field or a unique index's fields), sets `update` (by default every given field outside `conflict`) on the stored row. Returns it as stored.
   */
  upsert(
    values: Insertable<Row<M>>,
    options: { readonly conflict: ReadonlyArray<FieldName<M>>; readonly update?: ReadonlyArray<FieldName<M>> },
  ): Effect.Effect<M['Type'], SqlError>
  /** Adds each integer amount to its field on the rows matching `where`, which must name a field, in one statement. */
  increment(
    where: Where<M>,
    amounts: [CountField<M>] extends [never] ? never : { readonly [K in CountField<M>]?: number },
  ): Effect.Effect<void, SqlError>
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
type RepositoryOptions<R extends Relations> = {
  readonly models?: Models
  /** How the Model's rows relate to other tables' rows, by name: what `load` and `with` add to a row. */
  readonly relations?: R
}
type RepositoryOptionsArg<DB, M extends Model, R extends Relations> = [ForeignCodecs<DB, M>] extends [never]
  ? [options?: RepositoryOptions<R>]
  : [options: RepositoryOptions<R> & { readonly models: Models }]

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
export type RepositoryClass<Self, M extends Model, DB, D extends Deps, R extends Relations = {}> = (new (
  provided: Provided<D> & { readonly db: Db },
) => Repository<M, DB, R> & Provided<D>) &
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
  <M extends Model, const D extends Deps | undefined = undefined, const R extends Relations = {}>(
    model: M,
    deps?: D,
    ...[options]: RepositoryOptionsArg<DB, M, R>
  ): RepositoryClass<Self, M, DB, ResolvedDeps<D>, R> => {
    const relations: Relations = options?.relations ?? {}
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

    const columnOf = (name: string) => {
      const field = (model.columns as Record<string, Field>)[name]
      if (!field) throw new Error(`${model.table}.${name}: the Model has no such field`)
      return field.column
    }
    // Each condition of `where`, or undefined when an empty `in` list means no row can match.
    const terms = (where: object, required: boolean): ReadonlyArray<Term> | undefined => {
      const entries = Object.entries(where)
      // An empty or undefined filter would match every row.
      if (required && !entries.length) throw new Error(`${model.table}: an update or delete needs a filter`)
      const terms: Array<Term> = []
      for (const [name, value] of entries) {
        const at = `${model.table}.${name}`
        if (value === undefined) throw new Error(`${at}: a filter value is undefined`)
        const isCondition =
          typeof value === 'object' && value !== null && !Array.isArray(value) && columnOf(name).type !== 'json'
        if (!isCondition) {
          terms.push([name, 'eq', value])
          continue
        }
        const conditions = Object.entries(value)
        if (!conditions.length) throw new Error(`${at}: a condition needs an operator`)
        for (const [operator, operand] of conditions) {
          if (!Object.hasOwn(operators, operator)) throw new Error(`${at}: unknown operator "${operator}"`)
          if (operand === undefined) throw new Error(`${at}.${operator}: a filter value is undefined`)
          if (operator === 'in' || operator === 'notIn') {
            if (!Array.isArray(operand)) throw new Error(`${at}.${operator}: needs a list`)
            if (operator === 'in' && !operand.length) return undefined
            if (operand.length) terms.push([name, operator, [...new Set(operand)]])
          } else if (operand === null && operator !== 'eq' && operator !== 'ne')
            throw new Error(`${at}.${operator}: null is only equal or not equal`)
          else terms.push([name, operator as Operator, operand])
        }
      }
      return terms
    }
    const matching = <Q extends { where: (...args: any) => Q }>(q: Q, terms: ReadonlyArray<Term>): Q =>
      terms.reduce((q, [name, operator, value]) => {
        if (value === null) return q.where(name, operator === 'eq' ? 'is' : 'is not', null)
        if (operator === 'contains') {
          const pattern = `%${String(value).replace(/[\\%_]/g, (c) => `\\${c}`)}%`
          return q.where(sql<boolean>`lower(${sql.ref(name)}) like lower(${pattern}) escape '\\'`)
        }
        return q.where(name, operators[operator], value)
      }, q)
    const parameters = (terms: ReadonlyArray<Term>) =>
      terms.reduce((n, [, , value]) => n + (Array.isArray(value) ? value.length : value === null ? 0 : 1), 0)
    // The terms of each query a read sends: one, or one per slice of an `in` list over the parameter limit.
    const slices = (
      dialect: Dialect,
      terms: ReadonlyArray<Term>,
      ordered: boolean,
    ): ReadonlyArray<ReadonlyArray<Term>> => {
      const limit = parameterLimit[dialect]
      if (parameters(terms) <= limit) return [terms]
      const size = (term: Term) => (Array.isArray(term[2]) ? term[2].length : 0)
      const long = terms.reduce((longest, term, i) => (size(term) > size(terms[longest]!) ? i : longest), 0)
      const [name, operator, list] = terms[long]!
      const room = limit - parameters(terms) + (list as ReadonlyArray<unknown>).length
      // shortcut: one oversized `in` per read, unordered; bind the list as one array parameter if a query needs more.
      if (operator !== 'in' || ordered || room < 1)
        throw new Error(`${model.table}.${name}: the list is longer than the ${dialect} parameter limit`)
      const rest = terms.filter((_, i) => i !== long)
      const result: Array<ReadonlyArray<Term>> = []
      for (let i = 0; i < (list as ReadonlyArray<unknown>).length; i += room)
        result.push([...rest, [name, operator, (list as ReadonlyArray<unknown>).slice(i, i + room)]])
      return result
    }
    const isCount = (value: unknown): value is number => Number.isInteger(value)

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

      private ordered<Q extends SelectQueryBuilder<any, any, any>>(q: Q, options: ReadOptions<M> | undefined): Q {
        const { orderBy = [], limit, offset } = options ?? {}
        if (!orderBy.length && limit === undefined && offset === undefined) return q
        if (limit !== undefined && !(isCount(limit) && limit > 0))
          throw new Error(`${model.table}: a limit is a positive integer`)
        if (offset !== undefined && !(isCount(offset) && offset >= 0))
          throw new Error(`${model.table}: an offset is a non-negative integer`)
        for (const [name] of orderBy)
          if (columnOf(name).type === 'json') throw new Error(`${model.table}.${name}: a JSON field has no order`)
        const direction = orderBy.at(-1)?.[1] ?? 'asc'
        const listed = new Set(orderBy.map(([name]) => name as string))
        const keys = model.primaryKey.filter((name) => !listed.has(name)).map((name) => [name, direction] as const)
        let next = [...orderBy, ...keys].reduce((q, [name, dir]) => q.orderBy(name, dir) as Q, q)
        if (limit !== undefined) next = next.limit(limit) as Q
        // SQLite needs a limit before an offset; -1 is none.
        else if (offset !== undefined && this.dialect === 'sqlite') next = next.limit(-1) as Q
        if (offset !== undefined) next = next.offset(offset) as Q
        return next
      }

      private *rows(where: object, options?: ReadOptions<M>, one = false) {
        const found = terms(where, false)
        if (!found) return []
        const ordered = options?.orderBy?.length || options?.limit !== undefined || options?.offset !== undefined
        const rows: Array<unknown> = []
        for (const slice of slices(this.dialect, found, !!ordered)) {
          const query = this.ordered(matching(this.selectFrom().selectAll(), slice), options)
          rows.push(...(yield* this.run(one ? query.limit(1) : query)))
          if (one && rows.length) break
        }
        return rows
      }

      *all(options?: ReadOptions<M> & { readonly with?: ReadonlyArray<string> }) {
        return yield* this.load(
          (yield* decodeAll(yield* this.rows({}, options))) as ReadonlyArray<object>,
          options?.with ?? [],
        )
      }
      *filter(where: object, options?: ReadOptions<M> & { readonly with?: ReadonlyArray<string> }) {
        return yield* this.load(
          (yield* decodeAll(yield* this.rows(where, options))) as ReadonlyArray<object>,
          options?.with ?? [],
        )
      }
      *get(where: object, options?: { readonly with?: ReadonlyArray<string> }) {
        const [row] = yield* this.rows(where, undefined, true)
        if (row === undefined) return undefined
        const [loaded] = yield* this.load([(yield* decode(row)) as object], options?.with ?? [])
        return loaded
      }

      // The rows of `table` whose `column` is one of `keys`, in slices under the parameter limit, ordered by `order`.
      private *relatedRows(
        table: string,
        column: string,
        keys: ReadonlyArray<unknown>,
        order: ReadonlyArray<string>,
        build?: (keys: ReadonlyArray<unknown>) => SelectQueryBuilder<any, any, any>,
      ) {
        const rows: Array<Record<string, unknown>> = []
        const size = parameterLimit[this.dialect]
        for (let i = 0; i < keys.length; i += size) {
          const slice = keys.slice(i, i + size)
          const query = build ? build(slice) : this.query.selectFrom(table).selectAll().where(column, 'in', slice)
          rows.push(
            ...((yield* this.run(order.reduce((q, name) => q.orderBy(name), query))) as Array<Record<string, unknown>>),
          )
        }
        return rows
      }

      *relate(
        owner: Readonly<Record<string, unknown>>,
        name: string,
        values: ReadonlyArray<unknown>,
        options: { readonly by: string },
      ) {
        const relation = relations[name]
        if (!relation) throw new Error(`${model.table}: no relation "${name}"`)
        // shortcut: only `through` relations are written; `one` and `many` rows are written by their own Repository.
        if (relation.kind !== 'through') throw new Error(`${model.table}.${name}: relate writes a through relation`)
        const target = relation.target()
        const join = relation.join()
        const [key, ...composite] = target.primaryKey
        const [ownKey, ...ownComposite] = model.primaryKey
        if (!key || composite.length || !ownKey || ownComposite.length)
          throw new Error(`${model.table}.${name}: relate needs one primary key field on each side`)
        if (!(target.columns as Record<string, Field>)[options.by]?.column.unique)
          throw new Error(`${target.table}.${options.by}: relate stores targets by a unique field`)
        const ownerKey = owner[ownKey]
        if (ownerKey === undefined || ownerKey === null) throw new Error(`${model.table}: relate needs the owner's key`)
        const unique = [...new Set(values)]
        const rows = yield* Effect.forEach(unique, (value) => check(target.insert, { [options.by]: value }))
        const size = Math.floor(parameterLimit[this.dialect] / 2)
        const write = Effect.gen({ self: this }, function* () {
          yield* this.run(this.query.deleteFrom(join.table).where(relation.from, '=', ownerKey))
          const ids: Array<unknown> = []
          for (let i = 0; i < rows.length; i += size) {
            const chunk = rows.slice(i, i + size)
            yield* this.run(
              this.query
                .insertInto(target.table)
                .values(chunk as never)
                .onConflict((conflict) => conflict.doNothing()),
            )
            const found = yield* this.run(
              this.query
                .selectFrom(target.table)
                .select(key)
                .where(
                  options.by,
                  'in',
                  chunk.map((row) => (row as Record<string, unknown>)[options.by]),
                ),
            )
            ids.push(...found.map((row) => (row as Record<string, unknown>)[key]))
          }
          for (let i = 0; i < ids.length; i += size)
            yield* this.run(
              this.query
                .insertInto(join.table)
                .values(
                  ids.slice(i, i + size).map((id) => ({ [relation.from]: ownerKey, [relation.to]: id })) as never,
                ),
            )
        })
        yield* this.db.withTransaction(write)
      }

      *load(rows: ReadonlyArray<object>, names: ReadonlyArray<string>) {
        const added = rows.map((): Record<string, unknown> => ({}))
        const keyOf = (m: ModelStatics, kind: string) => {
          const [key, ...rest] = m.primaryKey
          if (!key || rest.length) throw new Error(`${m.table}: a ${kind} relation needs one primary key field`)
          return key
        }
        const field = (row: object, name: string) => (row as Record<string, unknown>)[name]
        for (const name of rows.length ? names : []) {
          const relation = relations[name]
          if (!relation) throw new Error(`${model.table}: no relation "${name}"`)
          const target = relation.target()
          const decodeTarget = Schema.decodeUnknownEffect(target as unknown as Schema.Codec<object>)
          const order = target.primaryKey.map((key) => `${target.table}.${key}`)
          if (relation.kind === 'one') {
            const key = keyOf(target, 'one')
            const keys = [...new Set(rows.map((row) => field(row, relation.foreignKey)).filter((v) => v != null))]
            const found = yield* this.relatedRows(target.table, key, keys, [])
            const byKey = new Map<unknown, object>()
            for (const row of found) byKey.set(row[key], yield* Effect.orDie(decodeTarget(row)))
            rows.forEach((row, i) => (added[i]![name] = byKey.get(field(row, relation.foreignKey)) ?? null))
            continue
          }
          const own = keyOf(model, relation.kind)
          const keys = [...new Set(rows.map((row) => field(row, own)))]
          const owner = relation.kind === 'many' ? relation.foreignKey : 'sleekRelationOwner'
          const found =
            relation.kind === 'many'
              ? yield* this.relatedRows(target.table, relation.foreignKey, keys, order)
              : yield* this.relatedRows(target.table, '', keys, order, (slice) => {
                  const join = relation.join().table
                  return this.query
                    .selectFrom(join)
                    .innerJoin(target.table, `${target.table}.${keyOf(target, 'through')}`, `${join}.${relation.to}`)
                    .selectAll(target.table)
                    .select(`${join}.${relation.from} as sleekRelationOwner`)
                    .where(`${join}.${relation.from}`, 'in', slice)
                })
          const groups = new Map<unknown, Array<object>>()
          for (const row of found) {
            const list = groups.get(row[owner]) ?? []
            list.push(yield* Effect.orDie(decodeTarget(row)))
            groups.set(row[owner], list)
          }
          rows.forEach((row, i) => (added[i]![name] = groups.get(field(row, own)) ?? []))
        }
        // A row keeps its class, so a Model's computed getters still work.
        return rows.map((row, i) => Object.assign(Object.create(Object.getPrototypeOf(row)), row, added[i]))
      }
      *count(where: object = {}) {
        const found = terms(where, false)
        if (!found) return 0
        let total = 0
        for (const slice of slices(this.dialect, found, false)) {
          const [row] = yield* this.run(
            matching(this.selectFrom().select(sql<number>`cast(count(*) as integer)`.as('count')), slice),
          )
          total += Number((row as { count: number | string }).count)
        }
        return total
      }
      *create(values: object, options?: { readonly onConflict?: 'ignore' }) {
        const row = yield* check(model.insert, values)
        const insert = this.insertInto()
        let query = Object.keys(row).length ? insert.values(row) : insert.defaultValues()
        if (options?.onConflict === 'ignore') query = query.onConflict((conflict) => conflict.doNothing())
        const [stored] = yield* this.run(query.returningAll())
        if (stored === undefined && options?.onConflict === 'ignore') return undefined
        return yield* decode(stored)
      }
      *createMany(values: ReadonlyArray<object>, options?: { readonly onConflict?: 'ignore' }) {
        if (!values.length) return []
        const rows = yield* Effect.forEach(values, (row) => check(model.insert, row))
        const columns = new Set(rows.flatMap((row) => Object.keys(row))).size
        if (!columns) throw new Error(`${model.table}: createMany needs a field in some row`)
        const size = Math.floor(parameterLimit[this.dialect] / columns)
        const insertChunks = Effect.gen({ self: this }, function* () {
          const stored: Array<unknown> = []
          for (let i = 0; i < rows.length; i += size) {
            let query = this.insertInto().values(rows.slice(i, i + size))
            if (options?.onConflict === 'ignore') query = query.onConflict((conflict) => conflict.doNothing())
            stored.push(...(yield* this.run(query.returningAll())))
          }
          return stored
        })
        // One statement is atomic; several share a transaction, a savepoint inside the caller's.
        return yield* decodeAll(yield* rows.length > size ? this.db.withTransaction(insertChunks) : insertChunks)
      }
      *upsert(
        values: object,
        options: { readonly conflict: ReadonlyArray<string>; readonly update?: ReadonlyArray<string> },
      ) {
        const { conflict } = options
        const sameSet = (fields: ReadonlyArray<string>) =>
          conflict.length === fields.length && conflict.every((name) => fields.includes(name))
        const uniqueIndexes = Object.values(model.indexes).filter((index) => index.unique)
        const isTarget =
          sameSet(model.primaryKey) ||
          (conflict.length === 1 && columnOf(conflict[0]!).unique) ||
          uniqueIndexes.some((index) =>
            sameSet(index.fields.map((entry) => (typeof entry === 'string' ? entry : entry[0]))),
          )
        if (!isTarget)
          throw new Error(`${model.table}: an upsert conflicts on the primary key, a unique field or a unique index`)
        const row = yield* check(model.insert, values)
        const update = options.update ?? Object.keys(row).filter((name) => !conflict.includes(name))
        for (const name of update)
          if (!Object.hasOwn(row, name)) throw new Error(`${model.table}.${name}: an upsert updates a given field`)
        if (!update.length) throw new Error(`${model.table}: an upsert needs a field to update`)
        const [stored] = yield* this.run(
          this.insertInto()
            .values(row)
            .onConflict((oc) =>
              oc
                .columns(conflict as never)
                .doUpdateSet((eb) => Object.fromEntries(update.map((name) => [name, eb.ref(`excluded.${name}`)]))),
            )
            .returningAll(),
        )
        return yield* decode(stored)
      }
      *increment(where: object, amounts: object) {
        const entries = Object.entries(amounts)
        if (!entries.length) throw new Error(`${model.table}: an increment needs a field`)
        for (const [name, amount] of entries) {
          const column = columnOf(name)
          if (column.type !== 'integer' || column.identity || column.references)
            throw new Error(`${model.table}.${name}: only an integer field that is no key can be incremented`)
          if (!isCount(amount)) throw new Error(`${model.table}.${name}: an increment is an integer`)
        }
        const found = terms(where, true)
        if (!found) return
        yield* this.run(
          matching(
            this.updateTable().set((eb) =>
              Object.fromEntries(entries.map(([name, amount]) => [name, eb(name as never, '+', amount)])),
            ),
            found,
          ),
        )
      }
      *update(where: object, values: object) {
        const row = yield* check(model.update, values)
        const found = terms(where, true)
        if (found) yield* this.run(matching(this.updateTable().set(row), found))
      }
      *delete(where: object) {
        const found = terms(where, true)
        if (found) yield* this.run(matching(this.deleteFrom(), found))
      }
    }
    // The defaults run as Effects on the prototype, so an override's `super` call gets the Effect.
    asEffects(Repository.prototype, Base.prototype, key)
    return Repository as never
  }
