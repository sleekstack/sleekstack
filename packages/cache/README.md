# @sleekstack/cache

A cache with TTL and tags, and rate limits, in memory or the app's database. A guide is at [`/docs/cache`](../../apps/docs/content/docs/cache.mdx); `apps/realworld/modules/articles/services/articles.ts` is the example.

| Export                                    | What it does                                                                                  |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| `Cache`, `CacheService`                   | The cache's Tag: the store's methods and `cached`                                          |
| `memoryCache`, `databaseCache`            | Memory lasts only for this process. Use the same database for the prerender command and web server to reuse prepared pages across processes.    |
| `cached({ key, ttl, schema, tags })`      | Wraps an Effect: the live entry at `key`, else the Effect's value stored for `ttl`             |
| `invalidate(...tags)`                     | Drops every entry with one of the tags                                                         |
| `revalidatePath(...paths)`                | Pass a path without its Locale segment or query. `revalidatePath('/tag/travel')` invalidates every origin, language and query with that path tag.                                                    |
| `rateLimit({ key, limit, window })`       | One hit on `key`; past `limit` in the window, `TooManyRequests`                                |
| `TooManyRequests`                         | A `Schema.TaggedError` with `retryAfter` in seconds: HTTP 429 with `Retry-After`              |
| `pageVersions` on a store | Both built-in stores implement `read` and `commit` for `pageCache.prerenderLocales`. A conditional commit rejects a live or prepared copy if the global tag, neutral path or variant changed during rendering. Positive `pageCache.stale` also requires `claim`, `renew` and `release`. |
| `pageVersions.publish(revisions, rename)` | Both built-in stores check the global and path generations before the synchronous rename. A conflict returns the changed path tags without publishing. Use the same database as live writers, or keep the source unchanged with a memory store. |
| `CacheStore`, `makeCache`, `memoryStore`, `databaseStore` | A store's methods, and a `CacheService` over one                              |
