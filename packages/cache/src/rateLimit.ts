import { Clock, Duration, Effect, Schema } from 'effect'
import { Cache, type CacheStore } from './cache.js'

/** Too many hits on a rate limit: `retryAfter` is the seconds until its window ends (HTTP 429, `Retry-After`). */
export class TooManyRequests extends Schema.TaggedError<TooManyRequests>()(
  'TooManyRequests',
  { retryAfter: Schema.Number },
  { httpApiStatus: 429 },
) {}

/** The options of `rateLimit`. */
export interface RateLimitOptions {
  /** What is limited, such as `login:email:ann@x.io`. */
  readonly key: string
  /** The hits allowed in one window. */
  readonly limit: number
  /** The window, opened by its first hit. */
  readonly window: Duration.Input
}

/** Counts one hit on `key` in `store`; past `limit` in the window it fails with `TooManyRequests`. */
export const limitIn =
  (store: CacheStore) =>
  ({ key, limit, window }: RateLimitOptions): Effect.Effect<void, TooManyRequests> =>
    Effect.gen(function* () {
      const { count, resetAt } = yield* store.hit(`rate:${key}`, Duration.fromInputUnsafe(window))
      if (count <= limit) return
      const now = yield* Clock.currentTimeMillis
      return yield* new TooManyRequests({ retryAfter: Math.max(1, Math.ceil((resetAt - now) / 1000)) })
    })

/** Counts one hit on `key` in the app's `Cache`; past `limit` in the window it fails with `TooManyRequests`. */
export const rateLimit = (options: RateLimitOptions): Effect.Effect<void, TooManyRequests, Cache> =>
  Effect.flatMap(Cache, (cache) => limitIn(cache)(options))

/** One action's rate limit for `RateLimits`: `key` names whose hits count, such as the viewer or the client address. */
export interface ActionRateLimit<E, R> {
  readonly limit: number
  readonly window: Duration.Input
  readonly key: string | Effect.Effect<string, E, R>
}

/**
 * A Policy for an Action Set's `policies`: each named action counts one hit on its rate limit, keyed
 * `<action>:<key>`, before it runs, and fails with `TooManyRequests` (429) past `limit` in the window. List it after
 * the Policy that signs the viewer in when `key` reads the viewer.
 */
export const RateLimits = <E = never, R = never>(limits: Readonly<Record<string, ActionRateLimit<E, R>>>) =>
  class RateLimitPolicy {
    authorize(action: string): Effect.Effect<void, E | TooManyRequests, R | Cache> {
      const options = limits[action]
      if (!options) return Effect.void
      const key = typeof options.key === 'string' ? Effect.succeed(options.key) : options.key
      return Effect.flatMap(key, (key) =>
        rateLimit({ key: `${action}:${key}`, limit: options.limit, window: options.window }),
      )
    }
  }
