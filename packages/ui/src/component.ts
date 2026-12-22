import { Cause, Context, Effect, Exit, Layer, Option, Result } from 'effect'
import type { Node } from './node.js'

/** A component: props in, an `Effect` of the rendered `Node` out. */
export type Component<P, E, R> = (props: P) => Effect.Effect<Node, E, R>

/**
 * Runs `app` with `layer` to a `Node`. Rejects with the original failure (from `E` or `LE`)
 * or the defect, never a `FiberFailure`; `onError` also receives the cause. Shared by renderers.
 */
export const runToNode = async <E, A, LE>(
  app: Effect.Effect<Node, E, A>,
  layer: Layer.Layer<A, LE, never>,
  { onError, runtime = Context.empty() }: RunOptions = {},
): Promise<Node> => nodeOrThrow(await Effect.runPromiseExitWith(runtime)(Effect.provide(app, layer)), onError)

/** How a render runs: `runtime` (default: empty) supplies the fibers' base services and references, such as the tracer. */
export interface RunOptions {
  readonly onError?: (cause: Cause.Cause<unknown>) => void
  readonly runtime?: Context.Context<never>
}

/** A render exit's node, or its original failure / defect thrown (never a `FiberFailure`); `onError` gets the cause. */
export const nodeOrThrow = (exit: Exit.Exit<Node, unknown>, onError?: (cause: Cause.Cause<unknown>) => void): Node => {
  if (Exit.isSuccess(exit)) return exit.value
  if (onError) safeReport(exit.cause, onError)
  const failure = Cause.findErrorOption(exit.cause)
  if (Option.isSome(failure)) throw failure.value
  const defect = Cause.findDefect(exit.cause)
  if (Result.isSuccess(defect)) throw defect.success
  throw Cause.squash(exit.cause)
}

/** Calls `onError`; a throwing sink is logged and never replaces the original outcome. */
const safeReport = (cause: Cause.Cause<unknown>, onError: (cause: Cause.Cause<unknown>) => void): void => {
  try {
    onError(cause)
  } catch (sinkError) {
    console.error(sinkError)
  }
}

/** Reports a renderer failure to `onError`, or `console.error` when absent. Never throws. */
export const reportRenderError = (error: unknown, onError?: (cause: Cause.Cause<unknown>) => void): void => {
  const cause = Cause.die(error)
  if (onError) safeReport(cause, onError)
  else console.error(cause)
}
