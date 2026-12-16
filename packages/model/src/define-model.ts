import { type Effect, Schema, SchemaIssue, Struct } from 'effect'
import { type ModelRecords, modelRecords } from './model-adapter'
import type { RecordId } from './registry'

const issuesOf = SchemaIssue.makeFormatterStandardSchemaV1()

/** Group a Schema failure by field path, as in `Draft.errors`. The empty path means the whole input. */
export function fieldErrors(error: Schema.SchemaError): Record<string, string[]> {
  const errors: Record<string, string[]> = Object.create(null)
  for (const issue of issuesOf(error.issue).issues) {
    const path = (issue.path ?? []).map((p) => String(typeof p === 'object' ? p.key : p)).join('.')
    const messages = (errors[path] ??= [])
    messages.push(issue.message)
  }
  return errors
}

const page = {
  limit: Schema.optional(Schema.Int.check(Schema.isGreaterThan(0))),
  offset: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
}

type Fields = Schema.Struct.Fields
type Only<F, K extends PropertyKey> = F & Record<Exclude<keyof F, K>, never>
type Optional<F extends Fields> = { [K in keyof F]: Schema.optional<F[K]> }
type Encoded<F extends Fields> = { [K in keyof F]: Schema.toEncoded<F[K]> }
type IdKeys<F extends Fields> = {
  [K in keyof Schema.Struct.Type<F>]-?: Schema.Struct.Type<F>[K] extends RecordId ? K : never
}[keyof Schema.Struct.Type<F>] &
  keyof F &
  string

type IdOf<F extends Fields, I> = I extends { readonly id: infer K }
  ? K extends keyof F
    ? Extract<F[K]['Type'], RecordId>
    : undefined
  : undefined

type ModelAccess<Id, Read extends Fields, C extends Fields, U extends Fields, Q extends Fields> = [Id] extends [
  undefined,
]
  ? {}
  : undefined extends Id
    ? {} | ModelRecords<Extract<Id, RecordId>, Read, C, U, Q>
    : ModelRecords<Extract<Id, RecordId>, Read, C, U, Q>

/** A Model's Schemas keep the decoded types, wire types and required Effect services of their fields. */
export type ModelDefinition<
  Name extends string,
  Read extends Fields,
  Create extends Fields,
  Update extends Fields,
  Draft extends Fields,
  Query extends Fields,
  Id extends RecordId | undefined = undefined,
> = {
  /** The name supplied to `defineModel`. Use it as the Record Type name when the two refer to the same data. */
  readonly name: Name
  /** A single read, including any related values supplied by the Server Service. */
  readonly schema: Schema.Struct<Read>
  /** Writable fields with the `create` overrides applied. Use the decoded result for the write. */
  readonly createSchema: Schema.Struct<Create>
  /** Create fields made optional, followed by the `update` overrides. */
  readonly updateSchema: Schema.Struct<Update>
  /** Encoded writable fields with Draft rules, independent of the create and update overrides. */
  readonly draftSchema: Schema.Struct<Draft>
  /** Optional filters and paging inputs, with `query` overrides. Decoding does not run a database query. */
  readonly querySchema: Schema.Struct<Query>
  /** An array of reads. Add totals or other page information in a separate response Schema. */
  readonly listSchema: Schema.$Array<Schema.Struct<Read>>
  /** A create form's `useDraft` spec. It copies only writable keys from the seed and decodes with `createSchema` on submission. */
  readonly draft: {
    readonly schema: () => Schema.Struct<Draft>
    readonly create: (seed: Schema.Struct.Type<Draft>) => Schema.Struct.Type<Draft>
    readonly toDto: (
      input: Schema.Struct.Type<Draft>,
    ) => Effect.Effect<Schema.Struct.Type<Create>, Schema.SchemaError, Schema.Struct.DecodingServices<Create>>
  }
} & ModelAccess<Id, Read, Create, Update, Query>

function override<A extends Fields, B extends Fields>(fields: A, overrides: B | undefined): Struct.Assign<A, B> {
  // Omitted overrides default to the empty field set in defineModel.
  return Struct.assign(fields, overrides ?? ({} as B))
}

/**
 * Derive native Effect Schemas from a Model. Only `writable` fields enter create, update and Draft inputs.
 * `create`, `update` and `draft` replace individual field Schemas. Updates inherit create checks and are
 * partial by default. Drafts start with the encoded writable fields and convert to create input in `toDto`.
 * `relations` are nested read Schemas, loaded by the Server Service. `filterable` adds optional query fields
 * to limit and offset. `query` adds or replaces query fields. Set `id` to a required string or number field
 * to add reactive Records and optional adapter operations. No database or Store is needed to define a Model.
 *
 * @throws TypeError if `writable` is empty, a writable or filterable field is unknown, a write or Draft
 * override targets a non-writable field, or a relation uses an existing field name.
 */
export function defineModel<
  const Name extends string,
  const F extends Fields,
  const W extends readonly [keyof F & string, ...(keyof F & string)[]],
  const C extends Fields = {},
  const U extends Fields = {},
  const D extends Fields = {},
  const R extends Fields = {},
  const K extends keyof F & string = never,
  const Q extends Fields = {},
  const I extends { readonly id?: IdKeys<F> | undefined } = {},
>(
  name: Name,
  def: {
    readonly fields: F
    readonly writable: W
    readonly create?: Only<C, W[number]>
    readonly update?: Only<U, W[number]>
    readonly draft?: Only<D, W[number]>
    readonly relations?: R & Partial<Record<keyof F, never>>
    readonly filterable?: readonly K[]
    readonly query?: Q
  } & I,
): ModelDefinition<
  Name,
  Struct.Assign<F, R>,
  Struct.Assign<Pick<F, W[number]>, C>,
  Struct.Assign<Optional<Struct.Assign<Pick<F, W[number]>, C>>, U>,
  Encoded<Struct.Assign<Pick<F, W[number]>, D>>,
  Struct.Assign<Struct.Assign<Optional<Pick<F, K>>, typeof page>, Q>,
  IdOf<F, I>
> {
  const writable = Struct.pick(def.fields, def.writable)
  // An empty Effect Struct accepts arbitrary object properties, so fail closed even for untyped callers.
  if (!def.writable.length || def.writable.some((key) => !Object.hasOwn(writable, key)))
    throw new TypeError(`${name}: expected writable field names`)
  for (const fields of [def.create, def.update, def.draft]) {
    for (const key of Reflect.ownKeys(fields ?? {})) {
      if (!Object.hasOwn(writable, key)) throw new TypeError(`${name}: ${String(key)} is not writable`)
    }
  }
  for (const key of Reflect.ownKeys(def.relations ?? {})) {
    if (Object.hasOwn(def.fields, key)) throw new TypeError(`${name}: relation shadows field ${String(key)}`)
  }
  for (const key of def.filterable ?? []) {
    if (!Object.hasOwn(def.fields, key)) throw new TypeError(`${name}: unknown filter ${String(key)}`)
  }
  const schema = Schema.Struct(override<F, R>(def.fields, def.relations))
  const createSchema = Schema.Struct(override<typeof writable, C>(writable, def.create))
  const partial = Struct.map(createSchema.fields, Schema.optional)
  const updateSchema = Schema.Struct(override<typeof partial, U>(partial, def.update))
  const draftSchema = Schema.Struct(Struct.map(override<typeof writable, D>(writable, def.draft), Schema.toEncoded))
  const filters: Optional<Pick<F, K>> = Struct.map(Struct.pick(def.fields, def.filterable ?? []), Schema.optional)
  const querySchema = Schema.Struct(override(Struct.assign(filters, page), def.query))
  const decode = Schema.decodeUnknownEffect(createSchema, { errors: 'all' })
  // A seed can be a full wire record. Draft overrides replace Schemas but never add or remove keys.
  const keys = Object.keys(writable) as (keyof typeof draftSchema.Type)[]
  const draft = {
    schema: () => draftSchema,
    create: (seed: typeof draftSchema.Type) => Struct.pick(seed, keys) as typeof seed,
    toDto: (input: typeof draftSchema.Type) => decode(input),
  }
  const model = {
    name,
    schema,
    createSchema,
    updateSchema,
    draftSchema,
    draft,
    querySchema,
    listSchema: Schema.Array(schema),
  }
  const id = def.id
  type Key = Extract<IdOf<F, I>, RecordId>
  const records = (key: string) => modelRecords(name, model, (value): Key => (value as Record<string, Key>)[key]!)
  if (id !== undefined && !Object.hasOwn(def.fields, id)) throw new TypeError(`${name}: unknown id field ${id}`)
  const access = id === undefined ? {} : records(id)
  return Object.assign(
    model,
    access as ModelAccess<
      IdOf<F, I>,
      typeof schema.fields,
      typeof createSchema.fields,
      typeof updateSchema.fields,
      typeof querySchema.fields
    >,
  )
}
