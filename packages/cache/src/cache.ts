import { Context, Duration, Effect, Option, Schema } from 'effect'

/** How long an entry lives: a `Duration` input such as `'1 hour'`. */
export type Ttl = Duration.Input

/** The options of `cached`. */
export interface CachedOptions<A, I> {
  /** The entry's key. */
  readonly key: string
  /** How long the entry lives. */
  readonly ttl: Ttl
  /** Encodes the value to JSON and decodes it back; an entry that no longer decodes is a miss. */
  readonly schema: Schema.Codec<A, I>
  /** The tags `invalidate` drops the entry by. */
  readonly tags?: ReadonlyArray<string>
}

/** A fixed window's count after one more hit, and when the window ends (epoch milliseconds). */
export interface Hits {
  readonly count: number
  readonly resetAt: number
}

/** Where a cache keeps its entries: a store never fails; a broken one is a defect. */
export interface CacheStore {
  /** The live entry at `key`. */
  readonly get: (key: string) => Effect.Effect<Option.Option<string>>
  /** Sets `key` for `ttl`, replacing its value and tags. */
  readonly set: (key: string, value: string, ttl: Duration.Duration, tags: ReadonlyArray<string>) => Effect.Effect<void>
  /** Drops `key`. */
  readonly delete: (key: string) => Effect.Effect<void>
  /** Drops every entry tagged `tag`. */
  readonly invalidate: (tag: string) => Effect.Effect<void>
  /** Counts one hit at `key` in a fixed window of `window`, the first hit opening it. */
  readonly hit: (key: string, window: Duration.Duration) => Effect.Effect<Hits>
}

/** A cache over a store, with `cached` to read through it. */
export interface CacheService extends CacheStore {
  /** `effect`'s value from the entry at `key`, else run and stored for `ttl`. */
  readonly cached: <A, I>(
    options: CachedOptions<A, I>,
  ) => <E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
}

/** The app's cache: `memoryCache` or `databaseCache`. */
export class Cache extends Context.Service<Cache, CacheService>()('@sleekstack/cache/Cache') {}

/** A `CacheService` over `store`. */
export const makeCache = (store: CacheStore): CacheService => ({
  ...store,
  cached:
    <A, I>({ key, ttl, schema, tags = [] }: CachedOptions<A, I>) =>
    <E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.gen(function* () {
        const json = Schema.fromJsonString(schema)
        const hit = Option.flatMap(yield* store.get(key), Schema.decodeOption(json))
        if (Option.isSome(hit)) return hit.value
        // shortcut: concurrent misses each run `effect`; add a per-key lock if one is expensive.
        const value = yield* effect
        yield* store.set(
          key,
          yield* Effect.orDie(Schema.encodeEffect(json)(value)),
          Duration.fromInputUnsafe(ttl),
          tags,
        )
        return value
      }),
})

/** `effect`'s value through the app's `Cache` (see `CacheService.cached`). */
export const cached =
  <A, I>(options: CachedOptions<A, I>) =>
  <E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R | Cache> =>
    Effect.flatMap(Cache, (cache) => cache.cached(options)(effect))

/** Drops every entry of the app's `Cache` tagged with one of `tags`. */
export const invalidate = (...tags: ReadonlyArray<string>): Effect.Effect<void, never, Cache> =>
  Effect.flatMap(Cache, (cache) => Effect.forEach(tags, cache.invalidate, { discard: true }))

/**
 * Drops the pages `start`'s page cache shares at each of `paths` (every query string), so the next visitor gets a fresh
 * render. Revalidating a tag is `invalidate`: every shared page carries the tag `page`.
 */
export const revalidatePath = (...paths: ReadonlyArray<string>): Effect.Effect<void, never, Cache> =>
  // `start` tags each shared page `page:<pathname>` (its `pageTag`).
  invalidate(...paths.map((path) => `page:${path}`))
