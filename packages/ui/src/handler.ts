import { Effect } from 'effect'

/** What a form `action` receives: the event's type and the submitted form's data, its submitter included. */
export interface ActionEvent {
  readonly type: string
  readonly formData: FormData
}
/**
 * A handler's result as an Effect: an Effect, a generator (`function*` yielding Effects) or nothing (a plain function).
 * Anything else, a Promise included, throws a `TypeError` naming `label`.
 */
export const handled = (label: string, r: unknown): Effect.Effect<void, never, any> => {
  if (Effect.isEffect(r)) return r as Effect.Effect<void, never, any>
  if (r === undefined) return Effect.void
  if (typeof (r as Generator | null)?.next === 'function' && typeof (r as Generator)[Symbol.iterator] === 'function')
    return Effect.gen(() => r as Generator<any, void, any>) as Effect.Effect<void, never, any>
  if (typeof (r as PromiseLike<unknown> | null)?.then === 'function')
    throw new TypeError(`${label} returned a Promise: return an Effect or use a generator`)
  throw new TypeError(`${label} returned neither an Effect, a generator nor undefined`)
}
/** The submitted form's data with its submitter, or `undefined` when `e` is not a form submit. */
export const submitData = (e: Event): FormData | undefined => {
  const form = e.target as HTMLFormElement | null
  if (e.type !== 'submit' || form?.tagName !== 'FORM') return undefined
  return new FormData(form, (e as SubmitEvent).submitter)
}
