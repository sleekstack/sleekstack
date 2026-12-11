import { type AnyFunction, Debouncer, type DebouncerOptions, Throttler, type ThrottlerOptions } from '@tanstack/pacer'
import { type Store, useEffect, useRef } from '@sleekstack/ui'
import { Effect } from 'effect'

interface Paced<TFn extends AnyFunction, O> {
  fn: TFn
  setOptions: (options: Partial<O>) => void
  flush: () => void
}

// One instance per component instance: each run gives it the run's `fn` and options; its removal runs a pending call.
const usePaced = <TFn extends AnyFunction, O, P extends Paced<TFn, O>>(
  make: () => P,
  fn: TFn,
  options: O,
): Effect.Effect<P, never, Store> =>
  Effect.gen(function* () {
    const ref = yield* useRef<P>(null)
    const paced = (ref.current ??= make())
    paced.fn = fn
    paced.setOptions(options)
    yield* useEffect(() => () => ref.current?.flush(), [])
    return paced
  })

/**
 * A TanStack `Debouncer` for the running component: `maybeExecute(...args)` calls `fn` once calls stop for
 * `options.wait` ms. The same instance on every run, calling the latest run's `fn` with its options; a call still
 * pending when the component is removed runs then.
 */
export const useDebouncer = <TFn extends AnyFunction>(
  fn: TFn,
  options: DebouncerOptions<TFn>,
): Effect.Effect<Debouncer<TFn>, never, Store> => usePaced(() => new Debouncer(fn, options), fn, options)

/**
 * A TanStack `Throttler` for the running component: `maybeExecute(...args)` calls `fn` at most once per
 * `options.wait` ms (the last call of a burst on the trailing edge, by default). The same instance on every run,
 * calling the latest run's `fn`; a call still pending when the component is removed runs then.
 */
export const useThrottler = <TFn extends AnyFunction>(
  fn: TFn,
  options: ThrottlerOptions<TFn>,
): Effect.Effect<Throttler<TFn>, never, Store> => usePaced(() => new Throttler(fn, options), fn, options)
