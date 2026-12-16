import { Atom, type AtomStore, Result } from '@sleekstack/core'
import { Store } from '@sleekstack/ui/internal'
import { type Context, Deferred, Effect, Option } from 'effect'
import { type RecordId, type Slot, slotOf } from './registry'

/** Writes `record` into the slot of `type` and `id`, and returns it. */
export const ingest = <A>(store: AtomStore, type: string, id: RecordId, record: A): A => {
  store.set(slotOf(store, type, id), { value: Option.some(record) })
  return record
}

/**
 * What a record's adapter Service implements: the read contract of one record type. `find` returns the record's wire
 * form (its fields' Encoded type) with any response envelope already removed. Failures are typed in `E`. The app
 * declares the Tag and supplies its Layer; writes stay service calls, whose answers the app `push`es.
 */
export interface RecordAdapter<W, E = any> {
  readonly find: (id: string) => Effect.Effect<W, E>
}

/** A Record Adapter Tag whose Service reads the wire form `W`. Writes go through the app's Server Service. */
export type AdapterTag<W = any> = Context.Service<any, RecordAdapter<W>>

/** The failure of the adapter's `find`. */
export type FindError<Ad extends AdapterTag> = Effect.Error<ReturnType<Ad['Service']['find']>>

// The build scope of an Effect atom lets `dispose` interrupt finds and wait for cleanup.
const findScope = Atom.keepAlive(Atom.make(() => Effect.scope))

/**
 * A slot atom is stable, but each push or eviction replaces its state, even when already empty.
 * Use that state as the version for both sharing a request and accepting its decoded response.
 */
export const findOf = <Id extends RecordId, A, E, R>(
  type: string,
  read: (id: Id) => Effect.Effect<A, E, R>,
  idOf: (record: A) => Id,
) => {
  // Distinct adapter bindings can share the Record, but not a pending request.
  const requests = new WeakMap<
    AtomStore,
    Map<ReturnType<typeof slotOf>, { snapshot: Slot<unknown>; result: Deferred.Deferred<A, E> }>
  >()
  return (id: Id): Effect.Effect<A, E, R | Store> =>
    Effect.flatMap(Store, (s) => {
      const built = s.get(findScope)
      // The build is synchronous; only an inert Store (server rendering) leaves it unbuilt.
      if (!Result.isSuccess(built)) return Effect.die(new Error(`find('${id}') of '${type}' needs a live Store`))
      let pending = requests.get(s)
      if (!pending) requests.set(s, (pending = new Map()))
      const calls = pending
      const slot = slotOf(s, type, id)
      const snapshot = s.get(slot)
      const running = calls.get(slot)
      if (running?.snapshot === snapshot) return Deferred.await(running.result)
      const call = { snapshot, result: Deferred.makeUnsafe<A, E>() }
      calls.set(slot, call)
      const work = Effect.suspend(() => read(id)).pipe(
        Effect.flatMap((record) => {
          if (s.get(slot) !== snapshot || idOf(record) !== id) return Effect.interrupt
          return Effect.succeed(ingest(s, type, id, record))
        }),
        Effect.onExit((exit) =>
          Effect.suspend(() => {
            if (calls.get(slot) === call) calls.delete(slot)
            return Deferred.done(call.result, exit)
          }),
        ),
      )
      return Effect.andThen(Effect.forkIn(work, built.value), Deferred.await(call.result))
    })
}
