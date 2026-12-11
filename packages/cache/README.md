# @sleekstack/cache

A cache with TTL and tags, and rate limits, in memory or the app's database. A guide is at [`/docs/cache`](../../apps/docs/content/docs/cache.mdx); `apps/realworld/modules/articles/services/articles.ts` is the example.

| Export                                    | What it does                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| `Cache`, `CacheService`                   | The cache's Tag: the store's methods and `cached`                                          |
| `memoryCache`, `databaseCache`            | `Cache` in this process's memory, or in the app's database (shared by every process on it)    |
| `cached({ key, ttl, schema, tags })`      | Wraps an Effect: the live entry at `key`, else the Effect's value stored for `ttl`             |
| `invalidate(...tags)`                     | Drops every entry with one of the tags                                                         |
| `revalidatePath(...paths)`                | Drops `start`'s shared pages at those paths                                                    |
| `rateLimit({ key, limit, window })`       | One hit on `key`; past `limit` in the window, `TooManyRequests`                                |
| `TooManyRequests`                         | A `Schema.TaggedError` with `retryAfter` in seconds: HTTP 429 with `Retry-After`              |
| `CacheStore`, `makeCache`, `memoryStore`, `databaseStore` | A store's methods, and a `CacheService` over one                              |
