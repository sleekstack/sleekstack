import { Atom, type AtomStore, Result } from '@sleekstack/core'
import { Store } from '@sleekstack/ui/internal'
import { Context, Deferred, Effect, FiberId, Option, type ParseResult, Scope } from 'effect'
import { slotOf } from './registry'

/** Writes `record` into the slot of `type` and `id`, and returns it. */
export const ingest = <A>(store: AtomStore, type: string, id: string, record: A): A => {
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

/** An adapter Tag whose Service reads and writes the wire form `W`. */
export type AdapterTag<W = any> = Context.Tag<any, RecordAdapter<W>>

/** The failure of the adapter's `find`. */
export type FindError<Ad extends AdapterTag> = Effect.Effect.Error<ReturnType<Context.Tag.Service<Ad>['find']>>

// One per Store: the in-flight `find` of each type and id, and a scope owning their fibers. The scope is the build scope
// of an Effect atom, so `dispose` closes it and waits for the interrupted calls' cleanup. A finished call leaves the map,
// so a failure is not reused.
interface InFlight {
  readonly calls: Map<string, Deferred.Deferred<any, any>>
  readonly scope: Scope.Scope
}
const inFlight = Atom.keepAlive(Atom.make(Effect.map(Effect.scope, (scope): InFlight => ({ calls: new Map(), scope }))))

/**
 * The `find` of record type `type`: the adapter's `find`, then `decode`, then a write into the map unless a save was
 * acknowledged after the request started. Concurrent calls for one id in a Store share one adapter call. The call runs
 * under the Store's scope: disposing the Store interrupts it, and nothing is written.
 */
export const findOf =
  <A, E, R>(
    type: string,
    adapter: AdapterTag,
    decode: (wire: unknown) => Effect.Effect<A, ParseResult.ParseError, R>,
  ) =>
  (id: string): Effect.Effect<A, E | ParseResult.ParseError, R | Store> =>
    Effect.flatMap(Store, (s) => {
      const built = s.get(inFlight)
      // The build is synchronous; only an inert Store (server rendering) leaves it unbuilt.
      if (!Result.isSuccess(built)) return Effect.dieMessage(`find('${id}') of '${type}' needs a live Store`)
      const own = built.value
      const key = JSON.stringify([type, id])
      const running = own.calls.get(key)
      if (running) return Deferred.await(running)
      const call = Deferred.unsafeMake<A, E | ParseResult.ParseError>(FiberId.none)
      own.calls.set(key, call)
      const work = adapter.pipe(
        Effect.flatMap((a) => a.find(id) as Effect.Effect<unknown, E>),
        Effect.flatMap(decode),
        Effect.map((record) => ingest(s, type, (record as { readonly id: string }).id, record)),
        Effect.onExit((exit) =>
          Effect.suspend(() => {
            if (own.calls.get(key) === call) own.calls.delete(key)
            return Deferred.done(call, exit)
          }),
        ),
      )
      return Effect.zipRight(Effect.forkIn(work, own.scope), Deferred.await(call))
    })
