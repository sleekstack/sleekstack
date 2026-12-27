/** The life of an app's process: it builds the Layers, runs, and stops on a signal. */

import { Config, Effect, Schema, SchemaIssue } from 'effect'
import type { AppRuntime } from './runtime.js'

/** Options for {@link runProcess}: `serve` for a process that runs until it is told to stop, `command` for one that ends. */
export type ProcessOptions = {
  /** What is built before the process starts and closed when it stops. */
  readonly runtime: Pick<AppRuntime, 'build' | 'stop'>
  /** Where the line about a failed start or an unclean stop goes. Default `console.error`. */
  readonly log?: (line: string) => void
} & (
  | {
      /** Called once the Layers are built. The Effect it returns runs when stopping starts, as with `onStop`. */
      readonly serve: () => Promise<Effect.Effect<void> | void>
      readonly command?: undefined
    }
  | {
      /** Called once the Layers are built. A signal cuts it off, along with the calls it runs. */
      readonly command: () => Promise<void>
      readonly serve?: undefined
    }
)

/** How long running work may take to finish, in seconds: `docker stop` kills a process after 10. */
const stopTimeout = Config.schema(
  Schema.FiniteFromString.check(Schema.isGreaterThanOrEqualTo(0)),
  'SLEEK_STOP_TIMEOUT',
).pipe(Config.withDefault(8))

/** `npm start` passes a Ctrl-C on to a process that has it already, so a signal this soon after is the same one. */
const SAME_SIGNAL = 500

const EXIT_CODES = { SIGINT: 130, SIGTERM: 143 }

/** Why the app did not start, for the log. A message may hold a configured value, so only names and tags are read. */
const startFailure = (error: any): string => {
  if (error?._tag === 'PublicValueError') return `${error.key}: ${error.reason}`
  if (error?._tag === 'ConfigError' && error.cause._tag === 'SchemaError') {
    const { issues } = SchemaIssue.makeFormatterStandardSchemaV1()(error.cause.issue)
    const settings = new Set(issues.map(({ path }) => path?.join('_')))
    return [...settings].map((name) => `${name}: missing or invalid`).join('\n')
  }
  const reason = error?.reason?._tag
  return `Failed to start: ${error?._tag ?? error?.code ?? error?.name ?? 'Error'}${reason ? ` (${reason})` : ''}`
}

/**
 * Owns an app's process: builds its Layers, then runs `serve` or `command`. On SIGTERM or SIGINT a service finishes its
 * running work within `SLEEK_STOP_TIMEOUT` seconds (8 by default), while a command is cut off; either way the Layers
 * close. A second signal ends the process at once.
 *
 * Resolves to the exit code, for the caller to exit with: 0, 1 when the app failed to start or work was cut off at the
 * limit, or 130 (SIGINT) and 143 (SIGTERM) for a command. A command's own error rejects, once the Layers are closed.
 */
export const runProcess = async ({ runtime, serve, command, log = console.error }: ProcessOptions): Promise<number> => {
  const signal: { code?: number; at: number } = { at: 0 }
  let resolve = () => {}
  const signalled = new Promise<void>((r) => (resolve = r))
  const onSignal = (name: keyof typeof EXIT_CODES) => {
    const now = performance.now()
    if (signal.code !== undefined && now - signal.at < SAME_SIGNAL) return
    if (signal.code !== undefined) process.exit(EXIT_CODES[name])
    signal.code = EXIT_CODES[name]
    signal.at = now
    resolve()
  }
  process.on('SIGINT', onSignal)
  process.on('SIGTERM', onSignal)
  // Neither a pending Promise nor a signal listener keeps Node running.
  const idle = setInterval(() => {}, 2 ** 30)
  try {
    let limit = 0
    let finish: Effect.Effect<void> | undefined
    let serving = false
    try {
      limit = (await Effect.runPromise(stopTimeout)) * 1000
      await Promise.race([runtime.build(), signalled])
      if (serve && signal.code === undefined) {
        finish = (await Promise.race([serve(), signalled])) ?? undefined
        serving = true
      }
    } catch (error) {
      log(startFailure(error))
      await runtime.stop(0)
      return 1
    }
    let failure: { readonly error: unknown } | undefined
    if (serving) await signalled
    else if (command && signal.code === undefined)
      await Promise.race([command(), signalled]).catch((error) => (failure = { error }))
    // A start or a command that a signal cut off is not waited for.
    const cutOff = signal.code !== undefined && !serving
    const unfinished = await runtime.stop(cutOff ? 0 : limit, finish)
    if (failure) throw failure.error
    if (cutOff) return command ? signal.code! : 0
    if (!unfinished) return 0
    log(`Stopped with ${unfinished} unfinished`)
    return 1
  } finally {
    clearInterval(idle)
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
  }
}
