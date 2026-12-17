/**
 * @sleekstack/model: the app's Models. A Model class declares its table's fields once for SQLite and
 * Postgres; it is the `Schema.Class` of the row (a Serializer reads its fields), and from it come the Kysely types a
 * Repository queries by and the columns `sleekstack make:migration` writes DDL for. Fields are camelCase and columns
 * snake_case: `createdAt` is `created_at`. It loads no driver, so the browser can import it; the Repository is
 * `@sleekstack/model/server`.
 */
import { Schema } from 'effect'
import { asEffects } from './effects.js'
import type { Generated } from 'kysely'

/** A field's column, as `sleekstack make:migration` writes it. */
export interface Column {
  readonly type: 'text' | 'integer'
  /** The column may hold null. */
  readonly null?: boolean
  /** What an insert that leaves the field out stores. */
  readonly default?: string | number
  readonly unique?: boolean
  /** Compared case-insensitively: `citext` in Postgres, `COLLATE NOCASE` in SQLite. */
  readonly nocase?: boolean
  /** The auto-numbered primary key. */
  readonly identity?: boolean
  /** The only values a text column may hold, checked by the database. */
  readonly choices?: ReadonlyArray<string>
  /** The key a foreign key points at, and what deleting that row does to this one. */
  readonly references?: {
    readonly table: string
    readonly column: string
    readonly onDelete?: 'cascade' | 'set null' | 'restrict'
  }
}

/** A Model's field: the Schema of its value, its column, and whether an insert may leave it out (`Filled`). */
export interface Field<S extends Schema.Top = Schema.Top, Filled extends boolean = boolean> {
  readonly schema: S
  readonly column: Column
  readonly filled: Filled
}

/** The options every field takes. */
export interface FieldOptions<A> {
  /** The column may hold null: the Schema is `NullOr`. */
  readonly null?: boolean
  /** What an insert that leaves the field out stores. */
  readonly default?: A
  readonly unique?: boolean
}

type Nullable<S extends Schema.Top, O> = O extends { readonly null: true } ? Schema.NullOr<S> : S
type Defaulted<O> = O extends { readonly default: string | number } ? true : false

const make = <S extends Schema.Top>(schema: S, column: Column, options: FieldOptions<unknown> = {}): Field => ({
  schema: options.null ? Schema.NullOr(schema) : schema,
  column: { ...column, ...options } as Column,
  filled: options.default !== undefined || column.identity === true,
})

/** The field builders. */
export const field = {
  /** The auto-numbered integer primary key: an insert leaves it out. */
  id: (): Field<Schema.Number, true> & { readonly column: { readonly identity: true } } =>
    make(Schema.Number, { type: 'integer', identity: true }) as never,

  /** A text field; `nocase` compares it case-insensitively. */
  text: <const O extends FieldOptions<string> & { readonly nocase?: boolean } = {}>(
    options?: O,
  ): Field<Nullable<Schema.String, O>, Defaulted<O>> => make(Schema.String, { type: 'text' }, options) as never,

  /** An integer field. */
  integer: <const O extends FieldOptions<number> = {}>(options?: O): Field<Nullable<Schema.Number, O>, Defaulted<O>> =>
    make(Schema.Number, { type: 'integer' }, options) as never,

  /** A text field that holds one of `values`, checked by the database. */
  choice: <const L extends ReadonlyArray<string>, const O extends FieldOptions<L[number]> = {}>(
    values: L,
    options?: O,
  ): Field<Nullable<Schema.Literals<L>, O>, Defaulted<O>> =>
    make(Schema.Literals(values), { type: 'text', choices: values }, options) as never,

  /** A foreign key to `model`'s primary key; `onDelete` is what deleting that row does to this one. */
  foreignKey: <const O extends FieldOptions<number> & { readonly onDelete?: 'cascade' | 'set null' | 'restrict' } = {}>(
    model: ModelStatics,
    options?: O,
  ): Field<Nullable<Schema.Number, O>, Defaulted<O>> => {
    const [key, ...rest] = model.primaryKey
    if (!key || rest.length) throw new Error(`A foreign key needs one primary key field on "${model.table}"`)
    const { onDelete, ...others } = options ?? ({} as O)
    const references = { table: model.table, column: columnName(key), ...(onDelete && { onDelete }) }
    return make(Schema.Number, { type: 'integer', references }, others) as never
  },
}

/** The column of field `name`: `createdAt` is `created_at`, as Kysely's `CamelCasePlugin` writes it. */
export const columnName = (name: string): string => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)

// Kysely maps a column back to its field by camelCasing it, so a name must survive the round trip.
const camelCase = /^[a-z][a-zA-Z0-9]*$/

type Fields = { readonly [name: string]: Field }
type Schemas<F extends Fields> = { readonly [K in keyof F]: F[K]['schema'] }
type Value<F extends Field> = F['schema']['Type']
// What an insert may leave out: a filled field, or a nullable one (it stores null), as Kysely's `Insertable` types it.
type Optional<F extends Field> = F extends Field<any, true> ? true : null extends Value<F> ? true : false
type InsertSchemas<F extends Fields> = {
  readonly [K in keyof F]: Optional<F[K]> extends true ? Schema.optionalKey<F[K]['schema']> : F[K]['schema']
}
type UpdateSchemas<F extends Fields> = { readonly [K in keyof F]: Schema.optionalKey<F[K]['schema']> }

/** What every Model class has besides its Schema: its SQL table, its fields' columns, and its write Schemas. */
export interface ModelStatics<
  Table extends string = string,
  F extends Fields = any,
  C extends Schema.Struct.Fields = Schema.Struct.Fields,
> {
  readonly table: Table
  /** Each field's declaration, by name: its Schema, its column, and whether an insert may leave it out. */
  readonly columns: F
  readonly primaryKey: ReadonlyArray<keyof F & string>
  /** The values an insert takes: a filled or nullable field may be left out. */
  readonly insert: Schema.Struct<InsertSchemas<F>>
  /** The values an update takes: any of the fields. */
  readonly update: Schema.Struct<UpdateSchemas<F>>
  /** Each computed field's Schema, by name: a getter of the class computes it from the row. */
  readonly computed: C
}

/** A Model class: the `Schema.Class` of its row, each field's value by its name, with its {@link ModelStatics}. */
export interface Model<Table extends string = string, F extends Fields = any>
  extends Schema.Top, ModelStatics<Table, F> {
  readonly fields: Schemas<F>
}

/** The base class `Model<Self>()(table, fields)` returns. */
export type ModelClass<Self, Table extends string, F extends Fields, C extends Schema.Struct.Fields> = Schema.Class<
  Self,
  Schema.Struct<Schemas<F>>,
  {}
> &
  ModelStatics<Table, F, C>

/**
 * A base class for the Model of the SQL table `table`: the class is the `Schema.Class` of
 * its row, so a Repository decodes each row into an instance. A generator method of the class runs as an Effect, as a
 * Service's does (`yield* note.render()`), and so does a `super` call to one. Its primary key is the `id()` field, or
 * `options.primaryKey` for a table without one. The fields are camelCase; each column is its snake_case name.
 *
 * Model methods are the class's own: a getter is a computed field, and `options.computed` gives each one a
 * Schema, so a Serializer may pick it as it picks a field. It reads the row's fields only through `this`, so a
 * Serializer runs it on a row a joined query returns too.
 *
 * @example
 * ```ts
 * import { field, Model } from '@sleekstack/model'
 * import { Schema } from 'effect'
 *
 * export class User extends Model<User>()('users', {
 *   id: field.id(),
 *   email: field.text({ unique: true, nocase: true }),
 * }) {}
 *
 * export class Note extends Model<Note>()('notes', {
 *   id: field.id(),
 *   authorId: field.foreignKey(User, { onDelete: 'cascade' }),
 *   body: field.text({ null: true }),
 * }, { computed: { excerpt: Schema.String } }) {
 *   get excerpt() {
 *     return (this.body ?? '').slice(0, 80)
 *   }
 * }
 * ```
 */
export const Model =
  <Self = never>() =>
  <const Table extends string, const F extends Fields, const C extends Schema.Struct.Fields = {}>(
    table: Table,
    fields: F,
    options?: { readonly primaryKey?: ReadonlyArray<keyof F & string>; readonly computed?: C },
  ): ModelClass<Self, Table, F, C> => {
    const schemas: Record<string, Schema.Top> = {}
    const insert: Record<string, Schema.Top> = {}
    const update: Record<string, Schema.Top> = {}
    for (const [name, f] of Object.entries(fields)) {
      if (!camelCase.test(name) || /[A-Z]{2}/.test(name))
        throw new Error(`Field "${table}.${name}" must be camelCase, without two capitals in a row`)
      schemas[name] = f.schema
      insert[name] = f.filled || f.column.null ? Schema.optionalKey(f.schema) : f.schema
      update[name] = Schema.optionalKey(f.schema)
    }
    const computed = options?.computed ?? ({} as C)
    for (const name of Object.keys(computed))
      if (Object.hasOwn(fields, name)) throw new Error(`Computed field "${table}.${name}" shadows a field`)
    const identity = Object.keys(fields).filter((name) => fields[name]!.column.identity)
    const base: { prototype: object } = Schema.Class<Self>(table)(schemas) as never
    // A Schema.Class is subclassed once, by the app's class, so the generator methods are turned into Effects by a class
    // put under the base (its `super()` finds it), when an instance of the app's class is first made or decoded.
    const Inherited = Object.getPrototypeOf(base)
    class Effectful extends Inherited {
      constructor(...args: Array<any>) {
        super(...args)
        asEffects(new.target.prototype, base.prototype)
      }
    }
    Object.setPrototypeOf(base, Effectful)
    Object.setPrototypeOf(base.prototype, Effectful.prototype)
    // The statics go on the base itself, for the same reason.
    return Object.assign(base, {
      table,
      columns: fields,
      primaryKey: options?.primaryKey ?? identity,
      insert: Schema.Struct(insert),
      update: Schema.Struct(update),
      computed,
    }) as never
  }

/** A row of `M` as Kysely types it: a field an insert may leave out is `Generated`. */
export type Row<M extends ModelStatics> = {
  -readonly [K in keyof M['columns']]: M['columns'][K] extends Field<any, true>
    ? Generated<Value<M['columns'][K]>>
    : Value<M['columns'][K]>
}

/** The Kysely database interface of `models`, each table by its SQL name: what a Repository's `query` is typed by. */
export type Database<Models extends Record<string, ModelStatics>> = {
  [K in keyof Models as Models[K]['table']]: Row<Models[K]>
}
