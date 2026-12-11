import { Duration, Effect } from 'effect'

/** The options of `health`. */
export interface HealthOptions {
  /** How long one check may take before it counts as failed. Default 5 seconds. */
  readonly timeout?: Duration.DurationInput
}

/** The body `health` answers with: `ok` when every check passed, and each check's result by name. */
export interface HealthReport {
  readonly status: 'ok' | 'error'
  readonly checks: Readonly<Record<string, 'ok' | 'error'>>
}

/**
 * Runs `checks` concurrently and answers 200 with a `HealthReport` when all pass, else 503: a Controller Method's
 * answer (`export const GET = () => health({ ... })`). A check fails when it fails, dies or runs past `timeout`; the
 * cause is logged as a warning, never answered.
 */
export const health = <R>(
  checks: Readonly<Record<string, Effect.Effect<unknown, unknown, R>>>,
  options: HealthOptions = {},
): Effect.Effect<Response, never, R> =>
  Effect.forEach(
    Object.entries(checks),
    ([name, check]) =>
      check.pipe(
        Effect.timeoutFail({ duration: options.timeout ?? Duration.seconds(5), onTimeout: () => 'timed out' }),
        Effect.as('ok' as const),
        Effect.catchAllCause((cause) =>
          Effect.as(Effect.logWarning(`health check "${name}" failed`, cause), 'error' as const),
        ),
        Effect.map((result) => [name, result] as const),
      ),
    { concurrency: 'unbounded' },
  ).pipe(
    Effect.map((results) => {
      const status = results.every(([, result]) => result === 'ok') ? 'ok' : 'error'
      const report: HealthReport = { status, checks: Object.fromEntries(results) }
      return Response.json(report, {
        status: status === 'ok' ? 200 : 503,
        headers: { 'cache-control': 'no-store' },
      })
    }),
  )
