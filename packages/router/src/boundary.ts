import type { Child, ComponentResult, Node } from '@sleekstack/ui'
import { Fragment, jsx } from '@sleekstack/ui/jsx-runtime'
import { Cause, Context, Effect, Option } from 'effect'
import { controlOf } from './resolve'

/** Shows the current page again with its loaders run fresh. `startRouter` provides it around every page. */
export class Retry extends Context.Service<Retry, Effect.Effect<void>>()('@sleekstack/router/Retry') {}

/** What an `error` file's component gets: the failure, and `retry`, which loads the page again. */
export interface ErrorProps {
  readonly error: unknown
  readonly retry: Effect.Effect<void>
}

// Without the router (a server render has no handlers to run it), a retry reloads the document.
const retry: Effect.Effect<void> = Effect.flatMap(Effect.serviceOption(Retry), (r) =>
  Option.isSome(r) ? r.value : Effect.sync(() => location.reload()),
)

/**
 * Renders `children`, or `fallback` with the failure when their render fails. A redirect, a not-found and an
 * interruption pass through. It catches the render it wraps: a re-render of a component inside, after an atom it read
 * changed, fails to the mount's `onError` as before.
 */
export const ErrorBoundary = (props: {
  readonly fallback: (props: ErrorProps) => ComponentResult
  readonly children?: Child
}): Effect.Effect<Node> =>
  Effect.catchCause(Fragment({ children: props.children }), (cause) => {
    if (controlOf(cause) || Cause.hasInterruptsOnly(cause)) return Effect.failCause(cause)
    const failure = Cause.findErrorOption(cause)
    const error = Option.isSome(failure) ? failure.value : Cause.squash(cause)
    return jsx(props.fallback, { error, retry })
  }) as Effect.Effect<Node>
