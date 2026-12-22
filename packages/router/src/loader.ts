import { Transfer, type StateTransfer } from '@sleekstack/ui'
import { type Cause, Context, Effect, Exit, Fiber, Layer, Option, Schema } from 'effect'
import { Route, routeLayer, type Match } from './index.js'

/** A route's loader: an Effect run for the matched route, its result read by the page with `useLoader`. */
export interface Loader<A, I, E = never, R = never> {
  readonly key: string
  readonly schema: Schema.Codec<A, I>
  readonly load: Effect.Effect<A, E, R>
  /** What a `Link` to its page warms on hover instead: another loader, or nothing (`false`). */
  readonly prefetch?: Loader<any, any, any, R> | false
}

/**
 * Declares a loader. `key` names it in the transfer payload; `schema` encodes its result for the client (R12).
 * `prefetch` is what a `Link` warms in its place: `false` for a load with an effect a hover must not cause (counting
 * a view), or a loader without one.
 */
export const loader = <A, I, E = never, R = never>(
  key: string,
  schema: Schema.Codec<A, I>,
  load: Effect.Effect<A, E, R>,
  options?: { readonly prefetch?: Loader<any, any, any, R> | false },
): Loader<A, I, E, R> =>
  options?.prefetch === undefined ? { key, schema, load } : { key, schema, load, prefetch: options.prefetch }

// A held result: `value` once decoded or loaded, `encoded` once encoded or sent by the server; `load` while loading,
// shared by `readers` reads.
export interface Held {
  value?: unknown
  encoded?: unknown
  load?: Fiber.Fiber<unknown, unknown>
  readers: number
  // A failure the router's resolve saw before the render: the page's read replays it once instead of loading again.
  failure?: Cause.Cause<unknown>
  // Set while a prefetch is unread: past it the load is stopped and the result dropped. A page read keeps it for good.
  expires?: number
}

/** How long a prefetched loader result waits for a page to read it (R13). */
const PREFETCH_TTL = 30_000

// A component may recover a failed read after its held result has already been removed.
export class ServerLoaders extends Map<string, Held> {
  failed = false

  ready(required: ReadonlyArray<string>) {
    return (
      !this.failed &&
      required.every((key) => this.has(key)) &&
      [...this.values()].every((held) => !held.load && !held.failure && held.encoded !== undefined)
    )
  }

  complete(body: string, required: ReadonlyArray<string>) {
    if (!this.ready(required)) return false
    if (!this.size) return true
    const payload = /<script type="application\/json" data-sleek-hydrate>(.*?)<\/script>$/s.exec(body)?.[1]
    if (!payload) return false
    try {
      const { v, transfer } = JSON.parse(payload)
      return (
        v === 1 &&
        [...this].every(
          ([key, held]) =>
            Object.hasOwn(transfer.loaders, key) &&
            JSON.stringify(transfer.loaders[key]) === JSON.stringify(held.encoded),
        )
      )
    } catch {
      return false
    }
  }
}

// Drops an expired prefetch, stopping its load if it is still running.
const evict = (all: Map<string, Held>, key: string, h: Held): Effect.Effect<void> => {
  all.delete(key)
  return h.load ? Effect.asVoid(Fiber.interrupt(h.load)) : Effect.void
}

// A detached load can finish after its reader has left. Only remove its own entry.
const start = <A, I, E, R>(
  all: Map<string, Held>,
  key: string,
  load: Effect.Effect<A, E, R>,
  schema: Schema.Codec<A, I>,
  e: Held,
) =>
  Effect.gen(function* () {
    all.set(key, e)
    // Started at once, as in Effect 3; a load that succeeded without waiting has already cleared `load` itself.
    const fiber = yield* Effect.forkDetach(
      Effect.flatMap(load, (value) =>
        Effect.map(Effect.orDie(Schema.encodeEffect(schema)(value)), (encoded) => {
          Object.assign(e, { value, encoded, load: undefined, prior: undefined })
          return value
        }),
      ).pipe(
        Effect.onExit((exit) =>
          Effect.sync(() => {
            if (Exit.isSuccess(exit)) return
            if (all instanceof ServerLoaders) all.failed = true
            if (all.get(key) !== e) return
            all.delete(key)
          }),
        ),
      ),
      { startImmediately: true },
    )
    const done = fiber.pollUnsafe()
    if (!done || Exit.isFailure(done)) e.load = fiber
    return e
  })

const trimSlash = (pathname: string) => pathname.replace(/(.)\/+$/, '$1')

/**
 * Where `l`'s result for `pathname` is held in `Loaders`. A trailing slash is dropped, so a page rendered at `/a` (as
 * prerendering does) hydrates from its results when a static server answers it at `/a/`.
 */
export const keyOf = (l: Loader<any, any, any, any>, pathname: string): string =>
  JSON.stringify([l.key, trimSlash(pathname)])

/** Loader results of one render or visit, keyed by loader key and pathname. */
export class Loaders extends Context.Service<Loaders, Map<string, Held>>()('@sleekstack/router/Loaders') {}

// A visit owns its writes. Only unused link previews cross visits, including links in retained layouts.
export class VisitLoaders extends Map<string, Held> {
  constructor(readonly previews: Map<string, Held>) {
    super()
  }

  claim(key: string) {
    const entry = this.previews.get(key)
    if (entry) {
      this.previews.delete(key)
      this.set(key, entry)
    }
    return entry
  }
}

/**
 * The loader's result for the matched route: a held result (sent by the server, or loaded earlier) returns at once,
 * a load in flight is shared, else the loader runs and its result is held. Put the page under `Pending` to show a
 * fallback meanwhile; a failure is the loader's typed error. The load is interrupted
 * when its last reader is.
 */
export const useLoader = <A, I, E, R>(l: Loader<A, I, E, R>): Effect.Effect<A, E, R | Route | Loaders> =>
  Effect.gen(function* () {
    const { pathname } = yield* Route
    const all = yield* Loaders
    const key = keyOf(l, pathname)
    let held = all.get(key) ?? (all instanceof VisitLoaders ? all.claim(key) : undefined)
    if (held?.failure) {
      all.delete(key)
      return yield* Effect.failCause(held.failure as Cause.Cause<E>)
    }
    if (held?.expires !== undefined) {
      if (held.expires >= Date.now()) delete held.expires
      else yield* evict(all, key, held).pipe(Effect.as((held = undefined)))
    }
    if (held && !held.load) {
      if (!('value' in held)) held.value = yield* Effect.orDie(Schema.decodeUnknownEffect(l.schema)(held.encoded))
      return held.value as A
    }
    held ??= yield* start(all, key, l.load, l.schema, { readers: 0 })
    const e = held
    if (!e.load) return e.value as A
    e.readers++
    return yield* (Fiber.join(e.load!) as Effect.Effect<A, E>).pipe(
      Effect.onExit((exit) =>
        Effect.sync(() => {
          e.readers--
          if (Exit.isFailure(exit) && !e.readers && all.get(key) === e) all.delete(key)
        }),
      ),
      Effect.onInterrupt(() => (e.readers > 0 || !e.load ? Effect.void : Fiber.interrupt(e.load))),
    )
  })

/**
 * Starts `l` for the route `m` unless its result is held or loading, and holds the result for a page to read within
 * a bounded time. A failure is silent: the page's own read runs the loader again.
 */
export const prefetchLoader = <A, I, E, R>(
  l: Loader<A, I, E, R>,
  m: Match<any, any>,
): Effect.Effect<void, never, Exclude<R, Route> | Loaders> =>
  Effect.gen(function* () {
    const results = yield* Loaders
    const key = keyOf(l, m.pathname)
    const all = results instanceof VisitLoaders ? results.previews : results
    if (results.has(key) || all.has(key)) return
    const e = yield* start(all, key, Effect.provide(l.load, routeLayer(m)), l.schema, {
      readers: 0,
      expires: Date.now() + PREFETCH_TTL,
    })
    yield* Effect.forkDetach(
      Effect.sleep(PREFETCH_TTL).pipe(
        Effect.andThen(
          Effect.suspend(() => (all.get(key) === e && e.expires !== undefined ? evict(all, key, e) : Effect.void)),
        ),
      ),
    )
  })

// Sends held results (encoded); a stream asks once per flush and gets only those not sent yet. An outer `Transfer`
// (query's, say) keeps working: its state travels beside the loaders'.
const transfer = (all: Map<string, Held>, inner: Option.Option<StateTransfer>): StateTransfer => {
  const sent = new Set<string>()
  return {
    dehydrate: () => {
      const fresh = [...all].filter(([k, h]) => 'encoded' in h && !h.load && !sent.has(k) && (sent.add(k), true))
      const loaders = fresh.length > 0 ? Object.fromEntries(fresh.map(([k, h]) => [k, h.encoded])) : undefined
      const rest = Option.isSome(inner) ? inner.value.dehydrate() : undefined
      return loaders === undefined && rest === undefined ? undefined : { loaders, rest }
    },
    hydrate: (state) => {
      const s = state as { loaders?: unknown; rest?: unknown } | null
      if (typeof s !== 'object' || s === null) throw new Error('loader state is not an object')
      if (s.loaders !== undefined) {
        if (typeof s.loaders !== 'object' || s.loaders === null) throw new Error('loader state is not an object')
        for (const [k, encoded] of Object.entries(s.loaders)) all.set(k, { encoded, readers: 0 })
      }
      if (s.rest !== undefined && Option.isSome(inner)) inner.value.hydrate(s.rest)
    },
  }
}

/** `Loaders` over `all` plus the `Transfer` carrying them. */
export const withLoaders = (all: Map<string, Held>): Layer.Layer<Loaders | Transfer> =>
  Layer.effect(Transfer, Effect.zipWith(Loaders, Effect.serviceOption(Transfer), transfer)).pipe(
    Layer.provideMerge(Layer.succeed(Loaders, all)),
  )
