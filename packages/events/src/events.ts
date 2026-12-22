import { Context, Effect, Layer, type Scope } from 'effect'

/** An event: an instance of a `Schema.TaggedClass`, told apart by its `_tag`. */
export interface Event {
  readonly _tag: string
}

/** An event's class: a `Schema.TaggedClass`, such as `class UserRegistered extends Schema.TaggedClass<...>()(...)`. */
export interface EventClass<A extends Event> {
  /** The class's tag: a `TaggedClass` given no other identifier. */
  readonly identifier: string
  new (...args: any): A
}

/** What runs when an event is published. */
export type Listener = (event: Event) => Effect.Effect<void, unknown>

/** The in-process event bus. */
export interface EventBus {
  /** Runs the listeners of `event`'s tag one after another; a failing listener is logged and never fails the publisher. */
  readonly publish: (event: Event) => Effect.Effect<void>
  /** Adds `listener` for `tag` until the scope closes. */
  readonly subscribe: (tag: string, listener: Listener) => Effect.Effect<void, never, Scope.Scope>
}

/** The app's event bus: provided by `eventsLayer`. */
export class Events extends Context.Service<Events, EventBus>()('@sleekstack/events/Events') {}

/** An in-process `Events`: listeners run in the publisher's process, in the order they subscribed. */
export const eventsLayer: Layer.Layer<Events> = Layer.sync(Events, () => {
  const listeners = new Map<string, Set<Listener>>()
  return {
    publish: (event) =>
      Effect.forEach(
        [...(listeners.get(event._tag) ?? [])],
        (listener) =>
          Effect.catchCause(listener(event), (cause) => Effect.logError(`a listener of ${event._tag} failed`, cause)),
        { discard: true },
      ),
    subscribe: (tag, listener) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const set = listeners.get(tag) ?? new Set()
          listeners.set(tag, set.add(listener))
        }),
        () => Effect.sync(() => listeners.get(tag)?.delete(listener)),
      ),
  }
})

/** Publishes `event` on the app's `Events`: its listeners run before this returns. */
export const publish = (event: Event): Effect.Effect<void, never, Events> =>
  Effect.flatMap(Events, (bus) => bus.publish(event))

/** The services an Effect, or a `function*`'s generator of Effects, requires. */
type ServicesOf<T> =
  T extends Effect.Effect<any, any, infer R>
    ? R
    : T extends Generator<infer Y, any, any>
      ? Y extends Effect.Effect<any, any, infer R>
        ? R
        : never
      : never

/**
 * `f()` as an Effect, called on every run so a retry gets a fresh generator: a generator runs as `Effect.gen` runs it.
 * An Effect is itself iterable, so it is asked first.
 */
const effectOf = (f: () => Effect.Effect<void, unknown, any> | Effect.fn.Return<void, unknown, any>) =>
  Effect.suspend(() => {
    const r = f()
    return Effect.isEffect(r) ? r : Effect.gen(() => r as Effect.fn.Return<void, unknown, any>)
  })

/**
 * A listener as a Layer, for a Layer File's default export: `handler` (returning an Effect, or a `function*`) runs on
 * every published `event`, with the services the Layer was built with.
 */
export const listen = <
  A extends Event,
  F extends (event: A) => Effect.Effect<void, unknown, any> | Effect.fn.Return<void, unknown, any>,
>(
  event: EventClass<A>,
  handler: F,
): Layer.Layer<never, never, Events | ServicesOf<ReturnType<F>>> =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const bus = yield* Events
      const context = yield* Effect.context<any>()
      yield* bus.subscribe(event.identifier, (e) =>
        Effect.provide(
          effectOf(() => handler(e as A)),
          context,
        ),
      )
    }),
  )
