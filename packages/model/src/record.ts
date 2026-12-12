import type { Atom } from '@sleekstack/core'
import { Store } from '@sleekstack/ui/internal'
import { type Context, Effect, Option, Schema } from 'effect'
import { type AdapterTag, type FindError, findOf, ingest, type RecordAdapter } from './adapter'
import { recordAtom, slotOf } from './registry'

/** What `defineRecord` takes: Effect Schema fields, with a string `id`. */
export type RecordFields = Schema.Struct.Fields & { readonly id: Schema.Codec<string, any, any> }

/** A record type made by `defineRecord`: one shared value per id in each Store. */
export interface RecordDefinition<T extends string, F extends RecordFields> {
  readonly type: T
  readonly schema: Schema.Struct<F>
  /** The record of `id` in the reading Store, `None` until pushed or after `evict`; the same atom for an id on every call. */
  readonly atom: (id: string) => Atom.Atom<Option.Option<Schema.Schema.Type<Schema.Struct<F>>>>
  /** Decodes `wire` with the fields' Schema and replaces the record of its id; a failure writes nothing. */
  readonly push: (
    wire: Schema.Struct.Encoded<F>,
  ) => Effect.Effect<
    Schema.Schema.Type<Schema.Struct<F>>,
    Schema.SchemaError,
    Store | Schema.Struct.DecodingServices<F>
  >
  /** Empties the record of `id`; its atom stays, and a later `push` fills it again. */
  readonly evict: (id: string) => Effect.Effect<void, never, Store>
}

/**
 * A record type with an adapter (`defineRecord(type, { fields, adapter })`): it also loads records through the
 * adapter's Service, which a Layer supplies, so a missing adapter Layer shows in `R`.
 */
export interface AdaptedRecord<
  T extends string,
  F extends RecordFields,
  Ad extends AdapterTag,
> extends RecordDefinition<T, F> {
  readonly adapter: Ad
  /**
   * The adapter's `find(id)`, decoded by the fields' Schema, then a write into the map. Concurrent calls for one id in a Store
   * share one adapter call; a failed call is not reused. Disposing the Store interrupts it and writes nothing.
   */
  readonly find: (
    id: string,
  ) => Effect.Effect<
    Schema.Schema.Type<Schema.Struct<F>>,
    FindError<Ad> | Schema.SchemaError,
    Store | Ad['Identifier'] | Schema.Struct.DecodingServices<F>
  >
}

/**
 * `defineRecord(type, { fields, adapter? })`: a record type. Every `push` of one type and id, from any source, writes
 * the same slot of the Store's identity map, and `atom(id)` reads it. A pushed record stays until the Store is disposed
 * or `evict(id)`, whether or not anything reads it. `adapter` is the app's Tag of a `RecordAdapter` Service: the record
 * then has `find`. Declare the Tag once at module level; never make one per call.
 */
export function defineRecord<
  const T extends string,
  F extends RecordFields,
  Ad extends Context.Service<any, RecordAdapter<Schema.Struct.Encoded<F>>>,
>(type: T, def: { readonly fields: F; readonly adapter: Ad }): AdaptedRecord<T, F, Ad>
export function defineRecord<const T extends string, F extends RecordFields>(
  type: T,
  def: { readonly fields: F },
): RecordDefinition<T, F>
export function defineRecord<const T extends string, F extends RecordFields>(
  type: T,
  def: { readonly fields: F; readonly adapter?: AdapterTag },
): RecordDefinition<T, F> {
  type A = Schema.Schema.Type<Schema.Struct<F>>
  const schema = Schema.Struct(def.fields)
  const decodeRaw = Schema.decodeUnknownEffect(schema)
  const decode = (wire: unknown) => decodeRaw(wire)
  const idOf = (record: A) => (record as unknown as { readonly id: string }).id
  const base: RecordDefinition<T, F> = {
    type,
    schema,
    atom: (id) => recordAtom(type, id) as Atom.Atom<Option.Option<A>>,
    push: (wire) =>
      Effect.flatMap(decode(wire), (record) => Effect.map(Store, (s) => ingest(s, type, idOf(record), record))),
    evict: (id) =>
      Effect.map(Store, (s) => s.update(slotOf(s, type, id), (slot) => ({ ...slot, value: Option.none() }))),
  }
  return def.adapter
    ? Object.assign(base, {
        adapter: def.adapter,
        find: findOf(type, def.adapter, decode),
      })
    : base
}
