import { type Effect, Schema, SchemaIssue, Struct } from 'effect'
import { type RecordOperations, recordOperations } from './record-adapter.js'
import type { RecordId } from './registry.js'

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

/** What `writable` adds: the write Schemas and a create form's `useDraft` spec. */
export type RecordWrites<Create extends Fields, Update extends Fields, Draft extends Fields> = {
  /** Writable fields with the `create` overrides applied. Use the decoded result for the write. */
  readonly createSchema: Schema.Struct<Create>
  /** Optional write fields with the Serializer's update checks and the explicit replacements applied. */
  readonly updateSchema: Schema.Struct<Update>
  /** Encoded writable fields with Draft rules, independent of the create and update overrides. */
  readonly draftSchema: Schema.Struct<Draft>
  /** A create form's `useDraft` spec. It copies only writable keys from the seed and decodes with `createSchema` on submission. */
  readonly draft: {
    readonly schema: () => Schema.Struct<Draft>
    readonly create: (seed: Schema.Struct.Type<Draft>) => Schema.Struct.Type<Draft>
    readonly toDto: (
      input: Schema.Struct.Type<Draft>,
    ) => Effect.Effect<Schema.Struct.Type<Create>, Schema.SchemaError, Schema.Struct.DecodingServices<Create>>
  }
}

/** A Record Type's Schemas keep the decoded types, wire types and required Effect services of their fields. */
export type RecordDefinition<
  Type extends string,
  Id extends RecordId,
  Read extends Fields,
  Create extends Fields,
  Update extends Fields,
  Draft extends Fields,
  Query extends Fields,
  Writable extends boolean,
> = {
  /** The name supplied to `defineRecord`: definitions with one type share their Records. */
  readonly type: Type
  /** A single read, including any related values supplied by the Server Service. */
  readonly schema: Schema.Struct<Read>
  /** Optional filters and paging inputs, with `query` overrides. Decoding does not run a database query. */
  readonly querySchema: Schema.Struct<Query>
  /** An array of reads. Add totals or other page information in a separate response Schema. */
  readonly listSchema: Schema.$Array<Schema.Struct<Read>>
} & (Writable extends true ? RecordWrites<Create, Update, Draft> : {}) &
  RecordOperations<Id, Read, Create, Update, Query, Writable>

function override<A extends Fields, B extends Fields>(fields: A, overrides: B | undefined): Struct.Assign<A, B> {
  // Omitted overrides default to the empty field set in defineRecord.
  return Struct.assign(fields, overrides ?? ({} as B))
}

function withWriteChecks<F extends Fields>(fields: F, defaults: Fields | undefined, replaced?: Fields): F {
  if (!defaults) return fields
  const checked: Record<PropertyKey, Schema.Constraint> = { ...fields }
  for (const [key, schema] of Object.entries(defaults)) {
    if (!Object.hasOwn(fields, key) || (replaced && Object.hasOwn(replaced, key))) continue
    const field = fields[key] as Schema.Top
    if (field === schema) continue
    // Only check decoded values, so the Record Type keeps its own codec and key optionality.
    const validate = Schema.decodeUnknownResult(Schema.toType(schema))
    checked[key] = field.check(
      Schema.makeFilter((value, _ast, options) => {
        if (value === undefined) return
        const result = validate(value, options)
        if (result._tag === 'Failure') return result.failure.issue
      }),
    )
  }
  return checked as F
}

/**
 * A Record Type: Effect Schemas for one kind of value the browser reads and writes, and one Record per `id` in each
 * Store's Identity Map. `id` names a required field that decodes to a string or number. Definitions with the same
 * `type` share their Records. Only `writable` fields enter create, update and Draft inputs; without `writable` the
 * type is read-only. A `serializer` supplies default write checks without changing the Record Type's fields or key
 * optionality. `create`, `update` and `draft` replace individual field Schemas. Updates are partial by default and
 * inherit explicit create replacements unless replaced again. Drafts start with the encoded writable fields and
 * convert to create input in `toDto`.
 * `relations` are nested read Schemas, loaded by the Server Service. `filterable` adds optional query fields to limit
 * and offset. `query` adds or replaces query fields. `.withAdapter` adds operations. No database is needed to define
 * one, and none is reachable from it.
 *
 * @throws TypeError if `id` is not a field, `writable` is empty or names an unknown field, a write or Draft override
 * targets a non-writable field, a relation uses an existing field name, or a filterable field is unknown.
 */
export function defineRecord<
  const Type extends string,
  const F extends Fields,
  const I extends IdKeys<F>,
  const W extends readonly [keyof F & string, ...(keyof F & string)[]] = never,
  const C extends Fields = {},
  const U extends Fields = {},
  const D extends Fields = {},
  const R extends Fields = {},
  const K extends keyof F & string = never,
  const Q extends Fields = {},
>(
  type: Type,
  def: {
    readonly id: I
    readonly fields: F
    readonly serializer?: { readonly input: { readonly fields: Fields }; readonly partial: { readonly fields: Fields } }
    readonly writable?: W
    readonly create?: Only<C, W[number]>
    readonly update?: Only<U, W[number]>
    readonly draft?: Only<D, W[number]>
    readonly relations?: R & Partial<Record<keyof F, never>>
    readonly filterable?: readonly K[]
    readonly query?: Q
  },
): RecordDefinition<
  Type,
  Extract<F[I]['Type'], RecordId>,
  Struct.Assign<F, R>,
  Struct.Assign<Pick<F, W[number]>, C>,
  Struct.Assign<Optional<Struct.Assign<Pick<F, W[number]>, C>>, U>,
  Encoded<Struct.Assign<Pick<F, W[number]>, D>>,
  Struct.Assign<Struct.Assign<Optional<Pick<F, K>>, typeof page>, Q>,
  [W] extends [never] ? false : true
> {
  if (!Object.hasOwn(def.fields, def.id)) throw new TypeError(`${type}: unknown id field ${def.id}`)
  const writable = Struct.pick(def.fields, def.writable ?? [])
  // An empty Effect Struct accepts arbitrary object properties, so fail closed even for untyped callers.
  if (def.writable && (!def.writable.length || def.writable.some((key) => !Object.hasOwn(writable, key))))
    throw new TypeError(`${type}: expected writable field names`)
  for (const fields of [def.create, def.update, def.draft]) {
    for (const key of Reflect.ownKeys(fields ?? {})) {
      if (!Object.hasOwn(writable, key)) throw new TypeError(`${type}: ${String(key)} is not writable`)
    }
  }
  for (const key of Reflect.ownKeys(def.relations ?? {})) {
    if (Object.hasOwn(def.fields, key)) throw new TypeError(`${type}: relation shadows field ${String(key)}`)
  }
  for (const key of def.filterable ?? []) {
    if (!Object.hasOwn(def.fields, key)) throw new TypeError(`${type}: unknown filter ${String(key)}`)
  }
  const schema = Schema.Struct(override<F, R>(def.fields, def.relations))
  const filters: Optional<Pick<F, K>> = Struct.map(Struct.pick(def.fields, def.filterable ?? []), Schema.optional)
  const querySchema = Schema.Struct(override(Struct.assign(filters, page), def.query))
  const reads = { type, schema, querySchema, listSchema: Schema.Array(schema) }
  const id = def.id
  type Id = Extract<F[I]['Type'], RecordId>
  const idOf = (value: typeof schema.Type): Id => (value as Record<string, Id>)[id]!
  if (!def.writable) return Object.assign(reads, recordOperations(type, reads, idOf)) as never
  const create = override<typeof writable, C>(writable, def.create)
  const createSchema = Schema.Struct(withWriteChecks(create, def.serializer?.input.fields, def.create))
  const partial = withWriteChecks(Struct.map(create, Schema.optional), def.serializer?.partial.fields, def.create)
  const updateSchema = Schema.Struct(override<typeof partial, U>(partial, def.update))
  const draftSchema = Schema.Struct(Struct.map(override<typeof writable, D>(writable, def.draft), Schema.toEncoded))
  const decode = Schema.decodeUnknownEffect(createSchema, { errors: 'all' })
  // A seed can be a full wire record. Draft overrides replace Schemas but never add or remove keys.
  const keys = Object.keys(writable) as (keyof typeof draftSchema.Type)[]
  const draft = {
    schema: () => draftSchema,
    create: (seed: typeof draftSchema.Type) => Struct.pick(seed, keys) as typeof seed,
    toDto: (input: typeof draftSchema.Type) => decode(input),
  }
  const record = { ...reads, createSchema, updateSchema, draftSchema, draft }
  return Object.assign(record, recordOperations(type, record, idOf)) as never
}
