import { Effect, Layer, TestContext, type TestServices } from 'effect'

/**
 * A test app's runner: each call runs `effect` over `layer` built afresh (an in-memory database is new for every test)
 * and the test services, so time stands still at 0 until `TestClock.adjust`. A Layer that fails to build, or an
 * Effect that fails, rejects the Promise with the failure.
 */
export const testRunner =
  <ROut, E>(layer: Layer.Layer<ROut, E>) =>
  <A, E2>(effect: Effect.Effect<A, E2, ROut | TestServices.TestServices>): Promise<A> =>
    Effect.runPromise(Effect.provide(effect, Layer.merge(Layer.orDie(layer), TestContext.TestContext)))
