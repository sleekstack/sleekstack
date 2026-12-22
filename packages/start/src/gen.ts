import { Effect } from 'effect'
import type { Call } from './class.js'

/**
 * What a hook the framework runs returns, as the Effect it runs as: an Effect as it is, a `function*`'s generator as
 * `Effect.gen` runs it (its `E` and `R` read from what it yields).
 */
export type AsEffect<T> = T extends Effect.Effect<any, any, any> ? T : Call<never, T>

/**
 * `f()` as {@link AsEffect} types it, called on every run, so a run again (a retry) gets a fresh generator. An Effect
 * is itself iterable, so it is told apart first.
 */
export const asEffect = <T>(f: () => T): AsEffect<T> =>
  Effect.suspend(() => {
    const r = f()
    return Effect.isEffect(r) ? r : Effect.gen(() => r as Generator<any, any, any>)
  }) as AsEffect<T>
