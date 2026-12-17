import { Effect, Layer } from 'effect'
import { TestClock } from 'effect/testing'

/** What a `testRunner` runs over `ROut`: an Effect, or a `function*` that yields Effects. */
export interface TestRun<ROut> {
  <Y extends Effect.Effect<any, any, ROut | TestClock.TestClock>, A>(body: () => Generator<Y, A, any>): Promise<A>
  <A, E>(effect: Effect.Effect<A, E, ROut | TestClock.TestClock>): Promise<A>
}

/**
 * A test app's runner: each call runs `effect` (or a `function*`, as `Effect.gen` runs it) over `layer` built afresh
 * (an in-memory database is new for every test) and the test services, so time stands still at 0 until
 * `TestClock.adjust`. A Layer that fails to build, or an Effect that fails, rejects the Promise with the failure.
 */
export const testRunner =
  <ROut, E>(layer: Layer.Layer<ROut, E>): TestRun<ROut> =>
  (effect: Effect.Effect<any, any, any> | (() => Generator<any, any, any>)) => {
    // A Tag is a class and an Effect, so `isEffect` is asked first.
    const run: Effect.Effect<any, any, any> = Effect.isEffect(effect)
      ? effect
      : Effect.gen(effect as () => Generator<any, any, any>)
    return Effect.runPromise(
      Effect.provide(run, Layer.merge(Layer.orDie(layer), TestClock.layer())) as Effect.Effect<any>,
    )
  }
