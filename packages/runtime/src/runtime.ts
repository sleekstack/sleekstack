/**
 * The app runtime `start` serves requests on. `configureRuntime` stores the config; the runtime is built lazily on
 * first use and held in a process-global slot (a `globalThis` symbol) so dev HMR and duplicate module copies share it.
 * The same config again is a no-op; a different one interrupts in-flight `runEffect` calls, then disposes the old
 * runtime.
 */

import { Cause, Context, Effect, Exit, Fiber, Layer, ManagedRuntime, Scope } from 'effect'

/** Why an error was reported: a call's defect, a finalizer/disposal failure, or a failed layer build. */
export interface ErrorInfo {
  readonly phase: 'call' | 'finalizer' | 'build'
}

/** Receives defects, finalizer failures and failed builds (never interruptions or control flow). A throw is swallowed. */
export type ErrorSink = (cause: Cause.Cause<unknown>, info: ErrorInfo) => void

/** Decides whether a thrown/failed value is framework control flow (e.g. a redirect) rather than an error. */
export type ControlFlowClassifier = (value: unknown) => boolean

/** Config for {@link configureRuntime}: one `ManagedRuntime` over `layer`. */
export interface RuntimeConfig {
  readonly layer: Layer.Layer<never, unknown, never>
  /** One sink for everything reported; `info.phase` says which kind. Default: `console.error`. */
  readonly onError?: ErrorSink
  /** Classifies control-flow throws (rethrown untouched, never reported). Default: nothing is control flow. */
  readonly isControlFlow?: ControlFlowClassifier
}

interface RuntimeSlot {
  config: RuntimeConfig | undefined
  /** In-progress interrupt-and-dispose of the previous runtime; new builds wait for it. */
  disposing: Promise<void> | undefined
  /** The runtime for the current config, created lazily; reset when its build fails. */
  runtime: ManagedRuntime.ManagedRuntime<any, any> | undefined
  /** In-flight `runEffect` fibers, interrupted on reconfigure before the runtime is disposed. */
  fibers: Set<Fiber.Fiber<any, any>>
}

const SLOT = Symbol.for('@sleekstack/runtime/runtime-slot/v5')
const getSlot = (): RuntimeSlot =>
  ((globalThis as { [SLOT]?: RuntimeSlot })[SLOT] ??= {
    config: undefined,
    disposing: undefined,
    runtime: undefined,
    fibers: new Set(),
  })

/**
 * Stores the runtime config. The same reference is a no-op; anything else interrupts in-flight `runEffect` calls, then
 * disposes the current runtime and replaces it. The runtime is built lazily on first use.
 */
export function configureRuntime(config: RuntimeConfig): void {
  const slot = getSlot()
  if (slot.config === config) return
  if (slot.config !== undefined) {
    const previous = slot.config
    const runtime = slot.runtime
    const fibers = [...slot.fibers]
    // New builds wait for this, so the old runtime's resources are released before the new ones are acquired.
    slot.disposing = Effect.runPromise(Fiber.interruptAll(fibers)).then(() =>
      runtime ? disposeReported(previous, runtime) : undefined,
    )
  }
  slot.config = config
  slot.runtime = undefined
  slot.fibers = new Set()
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

const runtimeFor = (slot: RuntimeSlot, config: RuntimeConfig): ManagedRuntime.ManagedRuntime<any, any> =>
  (slot.runtime ??= ManagedRuntime.make(config.layer) as ManagedRuntime.ManagedRuntime<any, any>)

/**
 * Runs `effect` on the configured runtime. `request` is built per call and released when the call ends. Defects and
 * finalizer failures go to `onError` once each; a finalizer failure never changes the result.
 *
 * @throws `RuntimeNotConfigured` (rejection) when called before `configureRuntime`.
 * @throws the squashed cause (rejection, as `Effect.runPromise`) on a typed failure, defect or interruption; a value the
 *   classifier marks as control flow is rethrown as-is.
 */
export async function runEffect<A, E, R>(effect: Effect.Effect<A, E, R>, options: RunEffectOptions = {}): Promise<A> {
  const slot = getSlot()
  const config = slot.config
  if (config === undefined) throw new RuntimeNotConfigured()
  const runtime = runtimeFor(slot, config)
  const disposing = slot.disposing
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

  // Registered synchronously, before the runtime finishes building, so a `configureRuntime()` issued right after
  // this call starts can still interrupt it.
  const fiber = Effect.runFork(
    Effect.gen(function* () {
      if (disposing) yield* Effect.promise(() => disposing)
      const built = yield* Effect.exit(runtime.contextEffect)
      if (Exit.isFailure(built)) return { buildFailure: built.cause } as const
      return { exit: yield* Effect.provide(program, built.value) } as const
    }),
  )
  slot.fibers.add(fiber)
  const outcome = await new Promise<
    Exit.Exit<{ buildFailure: Cause.Cause<unknown> } | { exit: Exit.Exit<A, unknown> }, never>
  >((resolve) => fiber.addObserver(resolve as never))
  slot.fibers.delete(fiber)
  if (Exit.isSuccess(outcome) && 'buildFailure' in outcome.value) {
    const failure = outcome.value.buildFailure
    // A failed build is not cached: the next call builds again.
    if (slot.runtime === runtime) slot.runtime = undefined
    const controlFlow = findControlFlow(failure, isControlFlow)
    if (controlFlow === undefined && !Cause.hasInterruptsOnly(failure)) report(config, failure, 'build')
    await disposeReported(config, runtime)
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
