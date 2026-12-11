import { Ranger, type RangerOptions } from '@tanstack/ranger'
import { type Store, useEffect, useLocal, useRef } from '@sleekstack/ui'
import { Effect } from 'effect'

/**
 * A TanStack `Ranger` (a range slider's handles, steps and ticks) for the running component: the same instance on every
 * run, with the run's options. A drag re-runs the component as the handle moves (unless `onDrag` is given); `onChange`
 * gets the instance once a handle is released or moved by an arrow key, its new values in `sortedValues`.
 */
export const useRanger = <TTrackElement extends Element>(
  options: RangerOptions<TTrackElement>,
): Effect.Effect<Ranger<TTrackElement>, never, Store> =>
  Effect.gen(function* () {
    const [, rerender] = yield* useLocal(0)
    const ref = yield* useRef<Ranger<TTrackElement>>(null)
    const config = { ...options, rerender: () => rerender((n) => n + 1) }
    const ranger = (ref.current ??= new Ranger(config))
    ranger.setOptions(config)
    yield* useEffect(() => ranger._willUpdate())
    return ranger
  })
