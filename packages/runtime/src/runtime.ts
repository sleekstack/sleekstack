/**
 * An app runtime builds an app's Layers, runs calls on them and stops. `configureRuntime` makes the one `start` serves
 * requests on: it is built lazily on first use and held in a process-global slot (a `globalThis` symbol) so dev HMR and
 * duplicate module copies share it. The same config again is a no-op; a different one interrupts in-flight `runEffect`
 * calls, then disposes the old runtime.
 */

import { Cause, Context, Duration, Effect, Exit, Fiber, Layer, ManagedRuntime, Option, Scope } from 'effect'

/** Why an error was reported: a call's defect, a finalizer/disposal failure, or a failed layer build. */
export interface ErrorInfo {
  readonly phase: 'call' | 'finalizer' | 'build'
}

/** Receives defects, finalizer failures and failed builds (never interruptions or control flow). A throw is swallowed. */
export type ErrorSink = (cause: Cause.Cause<unknown>, info: ErrorInfo) => void

/** Decides whether a thrown/failed value is framework control flow (e.g. a redirect) rather than an error. */
export type ControlFlowClassifier = (value: unknown) => boolean

/** Config for {@link configureRuntime} and {@link appRuntime}: one `ManagedRuntime` over `layer`. */
export interface RuntimeConfig {
  readonly layer: Layer.Layer<never, unknown, never>
  /** One sink for everything reported; `info.phase` says which kind. Default: `console.error`. */
  readonly onError?: ErrorSink
  /** Classifies control-flow throws (rethrown untouched, never reported). Default: nothing is control flow. */
  readonly isControlFlow?: ControlFlowClassifier
}

interface RuntimeSlot {
  config: RuntimeConfig | undefined
  runtime: ReplaceableRuntime | undefined
}

const SLOT = Symbol.for('@sleekstack/runtime/runtime-slot/v6')
const getSlot = (): RuntimeSlot =>
  ((globalThis as { [SLOT]?: RuntimeSlot })[SLOT] ??= { config: undefined, runtime: undefined })

/**
 * Stores the runtime config. The same reference is a no-op; anything else interrupts in-flight `runEffect` calls, then
 * disposes the current runtime and replaces it. The runtime is built lazily on first use.
 */
export function configureRuntime(config: RuntimeConfig): void {
  const slot = getSlot()
  if (slot.config === config) return
  // New builds wait for the old runtime's resources to be released before they acquire their own.
  slot.runtime = makeRuntime(config, slot.runtime?.replace())
  slot.config = config
}

/** Descriptive error for an unconfigured call, thrown at call time. */
export class RuntimeNotConfigured extends Error {
  constructor() {
    super(
      '[@sleekstack/runtime] runEffect was called before configureRuntime(); call configureRuntime({ layer }) first.',
    )
    this.name = 'RuntimeNotConfigured'
  }
}

/** Options for {@link runEffect}. */
export interface RunEffectOptions {
  /** Built per call and released when the call ends. */
  readonly request?: Layer.Layer<any, any, any>
}

/** The first classified value, boxed so a classified `undefined` is distinguishable from no match. */
const findControlFlow = (
  cause: Cause.Cause<unknown>,
  isControlFlow: ControlFlowClassifier,
): { readonly value: unknown } | undefined => {
  const values = [
    ...cause.reasons.filter(Cause.isDieReason).map((r) => r.defect),
    ...cause.reasons.filter(Cause.isFailReason).map((r) => r.error),
  ]
  const i = values.findIndex(isControlFlow)
  return i === -1 ? undefined : { value: values[i] }
}

const report = (config: RuntimeConfig, cause: Cause.Cause<unknown>, phase: ErrorInfo['phase']): void => {
  try {
    ;(config.onError ?? ((c) => console.error(Cause.pretty(c))))(cause, { phase })
  } catch (sinkError) {
    console.error('[@sleekstack/runtime] error sink threw; swallowing so the call result is unaffected:', sinkError)
  }
}

/** Disposes `runtime`, routing a finalizer failure to the sink instead of an unhandled rejection. */
const disposeReported = async (config: RuntimeConfig, runtime: ManagedRuntime.ManagedRuntime<any, any>) => {
  const exit = await Effect.runPromiseExit(runtime.disposeEffect)
  if (Exit.isFailure(exit)) report(config, exit.cause, 'finalizer')
}

/** What the Layers of one build registered with {@link onStop}; absent outside an app runtime. */
const StopHooks = Context.Reference<Set<Effect.Effect<void>> | undefined>('@sleekstack/runtime/StopHooks', {
  defaultValue: () => undefined,
})

/**
 * Registers `finish` while a Layer is built: it runs when the app starts to stop, before any Layer closes, and the
 * Layers stay open until it ends or the limit interrupts it. In a Layer built outside an app runtime, as in a test, it
 * never runs.
 */
export const onStop = <R>(finish: Effect.Effect<void, never, R>): Effect.Effect<void, never, R> =>
  Effect.contextWith((context: Context.Context<R>) =>
    Effect.sync(() => void Context.get(context, StopHooks)?.add(Effect.provideContext(finish, context))),
  )

/** An app's Layers, the calls that run on them, and their end. */
export interface AppRuntime {
  /** Builds the Layers now. When one fails it closes the others and rejects with the reason; the next use builds again. */
  readonly build: () => Promise<void>
  /** Runs `effect` on the Layers, built first when they are not: {@link runEffect} for this runtime. */
  readonly run: <A, E, R>(effect: Effect.Effect<A, E, R>, options?: RunEffectOptions) => Promise<A>
  /**
   * Runs what the Layers registered with {@link onStop} and waits for the running calls, those they start included,
   * then closes the Layers. What still runs at `limit` is interrupted, and the Layers get one second more to close.
   * Resolves to how much was cut off: 0 after a clean stop. Later calls are refused.
   *
   * `finish` runs beside the Layers' own Effects: a server passes the end of its connections, which start calls.
   */
  readonly stop: (limit: Duration.Input, finish?: Effect.Effect<void>) => Promise<number>
}

interface ReplaceableRuntime extends AppRuntime {
  /** Interrupts the running calls and closes the Layers, however long they take. */
  readonly replace: () => Promise<void>
}

/** How long the Layers may take to close once the limit is used up. */
const CLOSE_GRACE = 1000

/** A runtime of its own over `config`, apart from the one {@link configureRuntime} makes. */
export const appRuntime = (config: RuntimeConfig): AppRuntime => makeRuntime(config)

const makeRuntime = (config: RuntimeConfig, previous?: Promise<void>): ReplaceableRuntime => {
  /** Created on first use; reset when its build fails. */
  let managed: ManagedRuntime.ManagedRuntime<any, any> | undefined
  let hooks = new Set<Effect.Effect<void>>()
  /** In-flight calls. */
  const fibers = new Set<Fiber.Fiber<any, any>>()
  let stopping: Promise<number> | undefined
  let closed = false

  const current = () => {
    if (closed) throw new Error('[@sleekstack/runtime] the app has stopped')
    if (managed) return managed
    hooks = new Set()
    const layer = Layer.provide(config.layer, Layer.succeed(StopHooks, hooks))
    return (managed = ManagedRuntime.make(layer) as ManagedRuntime.ManagedRuntime<any, any>)
  }

  /** A failed build is not cached: the next use builds again. */
  const discard = (failed: ManagedRuntime.ManagedRuntime<any, any>) => {
    if (managed === failed) managed = undefined
    return disposeReported(config, failed)
  }

  const build = async () => {
    const runtime = current()
    await previous
    const built = await Effect.runPromiseExit(runtime.contextEffect)
    if (Exit.isSuccess(built)) return
    await discard(runtime)
    throw Cause.squash(built.cause)
  }

  const run = async <A, E, R>(effect: Effect.Effect<A, E, R>, options: RunEffectOptions = {}): Promise<A> => {
    const runtime = current()
    const isControlFlow = config.isControlFlow ?? (() => false)
    const program = Effect.gen(function* () {
      const scope = yield* Scope.make()
      const exit = yield* Effect.exit(
        Effect.gen(function* () {
          const request: Context.Context<any> = options.request
            ? yield* Layer.buildWithScope(options.request, scope)
            : (Context.empty() as Context.Context<any>)
          return yield* Effect.provide(effect, request as Context.Context<R>)
        }),
      )
      const closeExit = yield* Effect.exit(Scope.close(scope, exit))
      if (Exit.isFailure(closeExit)) report(config, closeExit.cause, 'finalizer')
      return exit
    })

    // Registered synchronously, before the runtime finishes building, so a `configureRuntime()` or a stop issued right
    // after this call starts still sees it.
    const fiber = Effect.runFork(
      Effect.gen(function* () {
        if (previous) yield* Effect.promise(() => previous)
        const built = yield* Effect.exit(runtime.contextEffect)
        if (Exit.isFailure(built)) return { buildFailure: built.cause } as const
        return { exit: yield* Effect.provide(program, built.value) } as const
      }),
    )
    fibers.add(fiber)
    const outcome = await new Promise<
      Exit.Exit<{ buildFailure: Cause.Cause<unknown> } | { exit: Exit.Exit<A, unknown> }, never>
    >((resolve) =>
      fiber.addObserver((exit) => {
        fibers.delete(fiber)
        resolve(exit as never)
      }),
    )
    if (Exit.isSuccess(outcome) && 'buildFailure' in outcome.value) {
      const failure = outcome.value.buildFailure
      const controlFlow = findControlFlow(failure, isControlFlow)
      if (controlFlow === undefined && !Cause.hasInterruptsOnly(failure)) report(config, failure, 'build')
      await discard(runtime)
      if (controlFlow !== undefined) throw controlFlow.value
      // Reject exactly as `Effect.runPromise` would.
      await Effect.runPromise(Effect.failCause(failure))
    }
    // An interrupted fiber never reaches `return`; its own Exit is the outcome.
    const exit: Exit.Exit<A, unknown> = Exit.isSuccess(outcome)
      ? (outcome.value as { exit: Exit.Exit<A, unknown> }).exit
      : (outcome as unknown as Exit.Exit<never, unknown>)
    if (Exit.isSuccess(exit)) return exit.value
    const cause = exit.cause
    const controlFlow = findControlFlow(cause, isControlFlow)
    if (controlFlow !== undefined) throw controlFlow.value
    if (!Cause.hasInterruptsOnly(cause) && Cause.hasDies(cause)) report(config, cause, 'call')
    throw Cause.squash(cause)
  }

  const finishHook = (finish: Effect.Effect<void>) =>
    Effect.catchCause(finish, (cause) =>
      Effect.sync(() => {
        if (!Cause.hasInterruptsOnly(cause)) report(config, cause, 'finalizer')
      }),
    )

  const stopWithin = (limit: number, finish?: Effect.Effect<void>) =>
    Effect.gen(function* () {
      const deadline = performance.now() + limit
      const finishing = finish ? [...hooks, finish] : [...hooks]
      let unfinished = finishing.length
      const work = yield* Effect.forkDetach(
        Effect.gen(function* () {
          yield* Effect.forEach(
            finishing,
            (finish) =>
              Effect.andThen(
                finishHook(finish),
                Effect.sync(() => void unfinished--),
              ),
            { concurrency: 'unbounded', discard: true },
          )
          // Only now can no connection start a call, though a running call may start another.
          while (fibers.size) yield* Fiber.awaitAll([...fibers])
          closed = true
        }),
      )
      yield* Effect.timeoutOption(Fiber.await(work), limit)
      closed = true
      const cutOff = unfinished + fibers.size
      const close = yield* Effect.forkDetach(
        Effect.andThen(
          Fiber.interruptAll([work, ...fibers]),
          Effect.promise(async () => managed && disposeReported(config, managed)),
        ),
      )
      const left = Math.max(0, deadline - performance.now()) + CLOSE_GRACE
      if (Option.isSome(yield* Effect.timeoutOption(Fiber.await(close), left))) return cutOff
      report(config, Cause.die(new Error('[@sleekstack/runtime] the Layers did not close in time')), 'finalizer')
      return cutOff + 1
    })

  return {
    build,
    run,
    stop: (limit, finish) => (stopping ??= Effect.runPromise(stopWithin(Duration.toMillis(limit), finish))),
    replace: () =>
      Effect.runPromise(Fiber.interruptAll([...fibers])).then(() => managed && disposeReported(config, managed)),
  }
}

/**
 * Runs `effect` on the configured runtime. `request` is built per call and released when the call ends. Defects and
 * finalizer failures go to `onError` once each; a finalizer failure never changes the result.
 *
 * @throws `RuntimeNotConfigured` (rejection) when called before `configureRuntime`.
 * @throws the squashed cause (rejection, as `Effect.runPromise`) on a typed failure, defect or interruption; a value the
 *   classifier marks as control flow is rethrown as-is.
 */
export function runEffect<A, E, R>(effect: Effect.Effect<A, E, R>, options?: RunEffectOptions): Promise<A> {
  return getSlot().runtime?.run(effect, options) ?? Promise.reject(new RuntimeNotConfigured())
}
