import type { AtomStore } from '@sleekstack/core'
import { Effect } from 'effect'

// `push` carries no fetch time, so loads and Acknowledged writes are ordered on one clock for every record type: each
// load and each write takes a tick, and a load does not replace a record written after the load started.
let clock = 0
const tick = () => ++clock
const started = new WeakMap<object, number>()

/**
 * `load`, a Loader's or a list's effect, its result stamped with the tick the load started at, so `enter` skips the
 * records written after it. The router holds the object a Loader returned until a page reads it, so a prefetch keeps
 * its stamp however late the page enters. A result the server sent has no stamp: it started before any write.
 */
export const stampLoad = <A extends object, E, R>(load: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.suspend(() => {
    const at = tick()
    return Effect.tap(load, (result) => Effect.sync(() => void started.set(result, at)))
  })

/** Per Store and record type: each id's last Acknowledged write, and the loaded results already entered. */
interface Order {
  readonly acked: Map<string, number>
  readonly entered: WeakSet<object>
}
const orders = new WeakMap<AtomStore, Map<string, Order>>()

export const orderOf = (store: AtomStore, type: string): Order => {
  let types = orders.get(store)
  if (!types) orders.set(store, (types = new Map()))
  let order = types.get(type)
  if (!order) types.set(type, (order = { acked: new Map(), entered: new WeakSet() }))
  return order
}

export const loadedAt = (loaded: object) => started.get(loaded) ?? 0
export { tick }
