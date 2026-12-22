import type { Atom } from '@sleekstack/core'
import { useAtomValue } from '@sleekstack/ui'
import { Store } from '@sleekstack/ui/internal'
import { Effect, Option, Schema } from 'effect'
import { ingest } from './adapter.js'
import { loadedAt, orderOf, stampLoad, tick } from './order.js'
import { idsOf, recordAtom, type RecordId, slotOf } from './registry.js'

/** Reactive access to one shared value per id in each Store. */
export interface RecordAccess<Id extends RecordId, F extends Schema.Struct.Fields> {
  /** The record of `id` in the reading Store, `None` until pushed or after `evict`; the same atom for an id on every call. */
  readonly atom: (id: Id) => Atom.Atom<Option.Option<Schema.Schema.Type<Schema.Struct<F>>>>
  /** Decodes `wire` with the fields' Schema and replaces the record of its id; a failure writes nothing. */
  readonly push: (
    wire: Schema.Struct.Encoded<F>,
  ) => Effect.Effect<
    Schema.Schema.Type<Schema.Struct<F>>,
    Schema.SchemaError,
    Store | Schema.Struct.DecodingServices<F>
  >
  /** Empties the record of `id`; its atom stays, and a later `push` fills it again. */
  readonly evict: (id: Id) => Effect.Effect<void, never, Store>
  /**
   * Pushes `records`, from `loaded` (a Loader's result), the first time the Store sees that object: they replace what
   * the map holds, except an id written (`acknowledge`, `retire`) after the load started (`stampLoad`). A re-render
   * never puts a loaded record back over a later write or a delete.
   */
  readonly enter: (
    loaded: object,
    records: ReadonlyArray<Schema.Struct.Encoded<F>>,
  ) => Effect.Effect<void, never, Store | Schema.Struct.DecodingServices<F>>
  /** `load` stamped with its start, its `select`ed records entered when it succeeds. */
  readonly load: <A extends object, E, R>(
    load: Effect.Effect<A, E, R>,
    select: (result: A) => ReadonlyArray<Schema.Struct.Encoded<F>>,
  ) => Effect.Effect<A, E, R | Store | Schema.Struct.DecodingServices<F>>
  /**
   * Pushes `wire`, a write's answer, as an Acknowledged write: no load that started before it replaces it. `previous`,
   * the id it had before a rename, is retired at the same tick.
   */
  readonly acknowledge: (
    wire: Schema.Struct.Encoded<F>,
    options?: { readonly previous?: Id },
  ) => Effect.Effect<Schema.Schema.Type<Schema.Struct<F>>, never, Store | Schema.Struct.DecodingServices<F>>
  /** Evicts `id` after a confirmed delete: no load that started before it puts the record back. */
  readonly retire: (id: Id) => Effect.Effect<void, never, Store>
  /**
   * Evicts every record of this type in the Store but those `keep` accepts, and forgets their writes: for a change of
   * signed-in user.
   */
  readonly evictAll: (keep?: (id: Id) => boolean) => Effect.Effect<void, never, Store>
  /** The record of `value`'s id in a Component, else `value` itself (never pushed, or evicted). */
  readonly use: (
    value: Schema.Schema.Type<Schema.Struct<F>>,
  ) => Effect.Effect<Schema.Schema.Type<Schema.Struct<F>>, never, Store>
}

export function recordAccess<Id extends RecordId, F extends Schema.Struct.Fields>(
  type: string,
  schema: Schema.Struct<F>,
  idOf: (value: Schema.Struct.Type<F>) => Id,
): RecordAccess<Id, F> {
  type A = Schema.Struct.Type<F>
  const decode = Schema.decodeUnknownEffect(schema)
  const key = (id: RecordId) => `${typeof id}:${id}`
  const atom = (id: Id) => recordAtom(type, id) as Atom.Atom<Option.Option<A>>
  const evict = (id: Id) =>
    Effect.map(Store, (s) => s.update(slotOf(s, type, id), (slot) => ({ ...slot, value: Option.none() })))
  // The app's Loaders and services decode with the same Schema, so a failed decode of their values is a defect.
  const decodeOrDie = (wire: Schema.Struct.Encoded<F>) => Effect.orDie(decode(wire))
  const enterAt = (store: Store['Service'], records: ReadonlyArray<Schema.Struct.Encoded<F>>, at: number) =>
    Effect.forEach(
      records,
      (wire) =>
        Effect.map(decodeOrDie(wire), (record) => {
          const id = idOf(record)
          if ((orderOf(store, type).acked.get(key(id)) ?? -Infinity) < at) ingest(store, type, id, record)
        }),
      { discard: true },
    )
  const retireAt = (store: Store['Service'], id: Id, at: number) => {
    orderOf(store, type).acked.set(key(id), at)
    return evict(id)
  }
  return {
    atom,
    push: (wire) =>
      Effect.flatMap(decode(wire), (record) => Effect.map(Store, (s) => ingest(s, type, idOf(record), record))),
    evict,
    enter: (loaded, records) =>
      Effect.flatMap(Store, (store) => {
        const { entered } = orderOf(store, type)
        if (entered.has(loaded)) return Effect.void
        entered.add(loaded)
        return enterAt(store, records, loadedAt(loaded))
      }),
    load: (load, select) =>
      Effect.flatMap(Effect.sync(tick), (at) =>
        Effect.tap(load, (result) => Effect.flatMap(Store, (store) => enterAt(store, select(result), at))),
      ),
    acknowledge: (wire, options) =>
      Effect.flatMap(Effect.all([Store, decodeOrDie(wire)]), ([store, record]) => {
        const at = tick()
        const id = idOf(record)
        orderOf(store, type).acked.set(key(id), at)
        ingest(store, type, id, record)
        const previous = options?.previous
        return previous === undefined || previous === id
          ? Effect.succeed(record)
          : Effect.as(retireAt(store, previous, at), record)
      }),
    retire: (id) => Effect.flatMap(Store, (store) => retireAt(store, id, tick())),
    evictAll: (keep) =>
      Effect.flatMap(Store, (store) => {
        const { acked } = orderOf(store, type)
        const gone = (idsOf(store, type) as Id[]).filter((id) => !keep?.(id))
        for (const id of gone) acked.delete(key(id))
        return Effect.forEach(gone, evict, { discard: true })
      }),
    use: (value) =>
      Effect.map(
        useAtomValue(atom(idOf(value))),
        Option.getOrElse(() => value),
      ),
  }
}
