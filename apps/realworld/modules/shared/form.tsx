/** @jsxImportSource @sleekstack/ui */
import { type Atom, Result } from '@sleekstack/core'
import { redirect, Route } from '@sleekstack/router'
import { type ActionEvent, type BoundAction, type FormAction, Store } from '@sleekstack/ui'
import { Cause, Effect, Option } from 'effect'

/** The messages a failed submit shows: field errors as `<field> <message>`, anything else as one line. */
const messagesOf = (error: unknown): ReadonlyArray<string> => {
  const e = error as { _tag?: string; errors?: Readonly<Record<string, ReadonlyArray<string>>> } | undefined
  if ((e?._tag === 'ValidationError' || e?._tag === 'Forbidden') && e.errors)
    return Object.entries(e.errors).flatMap(([field, messages]) => messages.map((m) => `${field} ${m}`))
  if (e?._tag === 'Unauthorized') return ['Your session has ended: sign in again']
  if (e?._tag === 'TooManyRequests') return ['Too many attempts: wait a minute and try again']
  if (e?._tag === 'Forbidden' || e?._tag === 'ValidationError' || e?._tag === 'DecodeError')
    return ['Check what you entered and try again']
  return ['Something went wrong: try again']
}

/** What a `useAction` result shows under its form: nothing, or the messages of its failure. */
export const errorsOf = (outcome: Result.Result<unknown, unknown>): ReadonlyArray<string> =>
  Result.isFailure(outcome) ? messagesOf(Option.getOrUndefined(Cause.findErrorOption(outcome.cause))) : []

/**
 * The form `action` for a `useAction` pair: runs it and, once `result` is a success, navigates to `to(value)`, where the
 * next page's loaders run again. After a failure it stays, and the Draft keeps its edits.
 */
export const toPage =
  <A,>(result: Atom.Atom<Result.Result<A, unknown>>, run: BoundAction<any>, to: (value: A) => string): FormAction =>
  (event: ActionEvent) =>
    Effect.andThen(
      run(event),
      Effect.flatMap(Store, (store) => {
        const outcome = store.get(result)
        return Result.isSuccess(outcome) ? redirect(to(outcome.value)) : Effect.void
      }),
    )

/** `toPage` to `/`, where the next page's loaders read the viewer again. */
export const toHome = (result: Atom.Atom<Result.Result<unknown, unknown>>, run: BoundAction<any>): FormAction =>
  toPage(result, run, () => '/')

/**
 * The messages of a form posted without JavaScript that failed: the server sends the page back with `?error=<tag>`.
 * Only the tag travels, so the page shows its own words for it, never text from the URL.
 */
export const postedErrors = Effect.map(Route, (m) => {
  const tag = new URLSearchParams(m.search).get('error')
  return tag ? messagesOf({ _tag: tag }) : []
})

export const ErrorList = ({ errors }: { errors: ReadonlyArray<string> }) =>
  errors.length > 0 ? (
    <ul class="error-messages">
      {errors.map((m, i) => (
        <li key={i}>{m}</li>
      ))}
    </ul>
  ) : (
    <></>
  )
