import { type Effect, Schema } from 'effect'

type Fields = Schema.Struct.Fields

/**
 * What a Serializer reads of a Model (a `Model` class of `@sleekstack/model`): its table, its row's fields, its
 * computed fields (each a getter of its `prototype`), the Schemas writes take, and each field's column, whose
 * `identity` marks the auto-numbered key no body may set.
 */
export interface SerializerModel<
  Columns extends Fields = Fields,
  Computed extends Fields = {},
  Insert extends Fields = Columns,
  Cols = {},
  Update extends Fields = {},
> {
  readonly table: string
  readonly fields: Columns
  readonly computed?: Computed
  readonly prototype?: object
  readonly insert?: { readonly fields: Insert }
  readonly update?: { readonly fields: Update }
  readonly columns?: Cols
}

/** A list of related rows a Serializer reads and validates by one field of their Model: `nested(TagModel, 'name')`. */
export interface NestedField<Read extends Schema.Top = Schema.Top, Write extends Schema.Top = Schema.Top> {
  /** The values as a read answers them. */
  readonly read: Read
  /** The values as a write takes them: each checked by the related Model's write rules for the field. */
  readonly write: Write
}

/**
 * Related rows, as a list of one field of `model`, for a Serializer's `nested`: read as that field's values, and
 * validated on a write by the field's insert Schema, so a refused value fails at its index (`tagList.2`) before anything
 * is saved. The Repository's `relate` saves them with the parent.
 */
export const nested = <const F extends Fields, const K extends keyof F & string, const I extends Fields = F>(
  model: { readonly fields: F; readonly insert?: { readonly fields: I } },
  field: K,
): NestedField<Schema.$Array<F[K]>, Schema.$Array<K extends keyof I ? I[K] : F[K]>> =>
  ({
    read: Schema.Array(model.fields[field]!),
    write: Schema.Array((model.insert?.fields[field as keyof I] ?? model.fields[field]) as never),
  }) as never

/** The fields whose column is the auto-numbered key. */
type Identity<Cols> = {
  [K in keyof Cols]: Cols[K] extends { readonly column: { readonly identity: true } } ? K : never
}[keyof Cols]

/** The fields a create body holds: each picked Model field a body may set, optional where an insert may leave it out. */
export type SerializerInput<Insert extends Fields, Picked extends string, Excluded> = {
  readonly [K in Picked & keyof Insert as K extends Excluded ? never : K]: Insert[K]
}

/** The fields an update body may hold, using the Model's partial write Schemas when present. */
export type SerializerPartial<Columns extends Fields, Picked extends string, Excluded, Update extends Fields = {}> = {
  readonly [K in Picked & keyof Columns as K extends Excluded ? never : K]: K extends keyof Update
    ? Update[K]
    : Schema.optionalKey<Columns[K]>
}

/** The picked fields and computed fields of the Model, then the `extra` fields. */
export type SerializerFields<
  Columns extends Fields,
  Picked extends string,
  Extra extends Fields,
  Computed extends Fields = {},
> = {
  readonly [K in Picked]: K extends keyof Columns ? Columns[K] : K extends keyof Computed ? Computed[K] : never
} & {
  readonly [K in keyof Extra]: Extra[K]
} extends infer F extends Fields
  ? { readonly [K in keyof F]: F[K] }
  : never

/** What `serialize` reads: the picked fields, or every field of the Model once a computed field is picked. */
type Source<Columns extends Fields, Picked extends string, Computed extends Fields> = [
  Extract<Picked, keyof Computed>,
] extends [never]
  ? { readonly [K in Picked & keyof Columns]: Columns[K]['Type'] }
  : { readonly [K in keyof Columns]: Columns[K]['Type'] }

/** A Serializer: a Model's fields as the fields of a Record Type, and rows as its values. */
export interface Serializer<
  Columns extends Fields,
  Picked extends string,
  Extra extends Fields,
  Computed extends Fields = {},
  Input extends Fields = {},
  Partial extends Fields = {},
> {
  /** The picked fields, then `extra`: pass them as `defineRecord`'s `fields`. */
  readonly fields: SerializerFields<Columns, Picked, Extra, Computed>
  readonly schema: Schema.Struct<SerializerFields<Columns, Picked, Extra, Computed>>
  /**
   * A row's picked fields, its picked computed fields (the Model's getters, run on the row), then the `extra` values.
   * Other fields are dropped, and so is an undefined value.
   */
  readonly serialize: (
    row: Source<Columns, Picked, Computed>,
    ...extra: keyof Extra extends never ? [] : [extra: Schema.Struct.Type<Extra>]
  ) => Schema.Struct.Type<SerializerFields<Columns, Picked, Extra, Computed>>
  /** A create body's Schema: the picked Model fields, less the auto-numbered key and `readOnly`. */
  readonly input: Schema.Struct<Input>
  /** An update body's Schema: the picked Model write fields, each optional. */
  readonly partial: Schema.Struct<Partial>
  /**
   * A create body as `input` decodes it, failing with every issue, each at its field's path. A field the
   * body may not set, such as the key, is dropped.
   */
  readonly validate: (body: unknown) => Effect.Effect<Schema.Struct.Type<Input>, Schema.SchemaError>
  /** An update body as `partial` decodes it: only the fields it holds. */
  readonly validatePartial: (body: unknown) => Effect.Effect<Schema.Struct.Type<Partial>, Schema.SchemaError>
}

/** The Model's getter of each computed field returns what its Schema takes. */
type Getters<Computed extends Fields> = keyof Computed extends never
  ? unknown
  : { readonly prototype: { readonly [K in keyof Computed]: Computed[K]['Type'] } }

/**
 * A Serializer of `model`: each of `fields` inherits the Model field's
 * Schema, or names a computed field (a getter of the Model, with its Schema in the Model's `computed`), and `extra`
 * declares the fields the Model does not compute, such as a nested author or a count. The result's `fields` are what a
 * Record Type declares; on the server, `serialize` turns a row into it. It validates input too: `validate` decodes a
 * create body of the picked Model fields, less the auto-numbered key and `readOnly`, and
 * `validatePartial` an update body, each field optional.
 *
 * @example
 * ```ts
 * import { field, Model } from '@sleekstack/model'
 * import { defineSerializer } from '@sleekstack/record'
 * import { Schema } from 'effect'
 *
 * class Note extends Model<Note>()(
 *   'notes',
 *   { id: field.id(), createdAt: field.text(), secret: field.text() },
 *   { computed: { day: Schema.String } },
 * ) {
 *   get day() {
 *     return this.createdAt.slice(0, 10)
 *   }
 * }
 * const NoteSerializer = defineSerializer(Note, { fields: ['id', 'day'], extra: { starred: Schema.Boolean } })
 *
 * NoteSerializer.serialize({ id: 1, createdAt: '2026-01-01T09:00', secret: 'x' }, { starred: true })
 * // { id: 1, day: '2026-01-01', starred: true }
 *
 * defineSerializer(Note, { fields: ['id', 'createdAt'] }).validate({ id: 9, createdAt: '2026-01-01T09:00' })
 * // Effect.succeed({ createdAt: '2026-01-01T09:00' }): the key is the database's
 * ```
 */
export const defineSerializer = <
  Columns extends Fields,
  const Picked extends (keyof Columns | keyof Computed) & string,
  const Extra extends Fields = {},
  Computed extends Fields = {},
  Insert extends Fields = Columns,
  Cols = {},
  const ReadOnly extends Picked = never,
  Update extends Fields = {},
  const Nested extends Readonly<Record<string, NestedField>> = {},
>(
  model: SerializerModel<Columns, Computed, Insert, Cols, Update> & Getters<Computed>,
  options: {
    readonly fields: ReadonlyArray<Picked>
    readonly extra?: Extra
    /** Picked fields a body may not set; the auto-numbered key never is. */
    readonly readOnly?: ReadonlyArray<ReadOnly>
    /** Lists of related rows a body may set and a read answers, each made with `nested(model, field)`. */
    readonly nested?: Nested
  },
): Serializer<
  Columns,
  Picked,
  Extra & { readonly [K in keyof Nested]: Nested[K]['read'] },
  Computed,
  SerializerInput<Insert, Picked, ReadOnly | Identity<Cols>> & {
    readonly [K in keyof Nested]: Schema.optionalKey<Nested[K]['write']>
  },
  SerializerPartial<Columns, Picked, ReadOnly | Identity<Cols>, Update> & {
    readonly [K in keyof Nested]: Schema.optionalKey<Nested[K]['write']>
  }
> => {
  const computed: Fields = model.computed ?? {}
  const fields: Record<string, Fields[string]> = {}
  let getters = false
  for (const name of options.fields) {
    if (Object.hasOwn(model.fields, name)) fields[name] = model.fields[name]!
    else if (Object.hasOwn(computed, name) && model.prototype && name in model.prototype) {
      fields[name] = computed[name]!
      getters = true
    } else throw new Error(`Model "${model.table}" has no field or computed field "${name}"`)
  }
  const createFields: Record<string, Schema.Constraint> = {}
  const updateFields: Record<string, Schema.Constraint> = {}
  const columns = (model.columns ?? {}) as Record<string, { readonly column?: { readonly identity?: boolean } }>
  const insert: Fields | undefined = model.insert?.fields
  const update: Fields | undefined = model.update?.fields
  for (const name of options.fields) {
    if (
      !Object.hasOwn(model.fields, name) ||
      options.readOnly?.includes(name as never) ||
      columns[name]?.column?.identity
    )
      continue
    const schema = model.fields[name]!
    createFields[name] = insert?.[name] ?? schema
    updateFields[name] = update?.[name] ?? Schema.optionalKey(schema)
  }
  for (const [name, { write }] of Object.entries(options.nested ?? {})) {
    createFields[name] = Schema.optionalKey(write)
    updateFields[name] = Schema.optionalKey(write)
  }
  const input = Schema.Struct(createFields)
  const partial = Schema.Struct(updateFields)
  const extra = {
    ...options.extra,
    ...Object.fromEntries(Object.entries(options.nested ?? {}).map(([name, { read }]) => [name, read])),
  }
  for (const [name, schema] of Object.entries(extra)) {
    if (Object.hasOwn(fields, name)) throw new Error(`Extra field "${name}" shadows a field of "${model.table}"`)
    fields[name] = schema
  }
  return {
    fields,
    schema: Schema.Struct(fields),
    input,
    partial,
    validate: Schema.decodeUnknownEffect(input, { errors: 'all' }),
    validatePartial: Schema.decodeUnknownEffect(partial, { errors: 'all' }),
    serialize: (row: object, extra?: object) => {
      // The getters run on the row, a Model instance or not, as an instance of the Model.
      const source: Record<string, unknown> = getters ? Object.assign(Object.create(model.prototype!), row) : row
      const picked = options.fields.map((name) => [name, source[name]] as const)
      return { ...Object.fromEntries(picked.filter(([, value]) => value !== undefined)), ...extra }
    },
  } as never
}
