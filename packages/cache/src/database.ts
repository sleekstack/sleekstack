import { Db } from '@sleekstack/db'
import { Clock, Duration, Effect, Layer, Option } from 'effect'
import { Cache, type CacheStore, makeCache } from './cache.js'

const TABLES = [
  `CREATE TABLE IF NOT EXISTS sleek_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sleek_cache_tags (
    tag TEXT NOT NULL,
    key TEXT NOT NULL REFERENCES sleek_cache (key) ON DELETE CASCADE,
    PRIMARY KEY (tag, key)
  )`,
]

/**
 * A `CacheStore` in the app's database (tables `sleek_cache` and `sleek_cache_tags`, created when missing), shared by
 * every process on it and timed by the Effect `Clock`.
 */
export const databaseStore = Effect.gen(function* () {
  const sql = yield* Db
  yield* Effect.forEach(TABLES, (table) => sql.unsafe(table), { discard: true })
  const now = Clock.currentTimeMillis
  // shortcut: an expired row is dropped only when its key is set again; prune the table on a schedule once jobs exist.
  const store: CacheStore = {
    get: (key) =>
      Effect.flatMap(
        now,
        (at) => sql<{ value: string }>`
        SELECT value FROM sleek_cache WHERE key = ${key} AND expires > ${at}`,
      ).pipe(
        Effect.map((rows) => Option.fromNullishOr(rows[0]?.value)),
        Effect.orDie,
      ),
    set: (key, value, ttl, tags) =>
      Effect.gen(function* () {
        const expires = (yield* now) + Duration.toMillis(ttl)
        yield* sql`DELETE FROM sleek_cache_tags WHERE key = ${key}`
        yield* sql`INSERT INTO sleek_cache (key, value, expires) VALUES (${key}, ${value}, ${expires})
          ON CONFLICT (key) DO UPDATE SET value = excluded.value, expires = excluded.expires`
        for (const tag of new Set(tags)) yield* sql`INSERT INTO sleek_cache_tags (tag, key) VALUES (${tag}, ${key})`
      }).pipe(sql.withTransaction, Effect.orDie),
    delete: (key) => Effect.orDie(sql`DELETE FROM sleek_cache WHERE key = ${key}`),
    invalidate: (tag) =>
      Effect.orDie(sql`DELETE FROM sleek_cache WHERE key IN (SELECT key FROM sleek_cache_tags WHERE tag = ${tag})`),
    hit: (key, window) =>
      Effect.flatMap(
        now,
        (at) => sql<{ value: string; expires: number }>`
        INSERT INTO sleek_cache (key, value, expires) VALUES (${key}, '1', ${at + Duration.toMillis(window)})
        ON CONFLICT (key) DO UPDATE SET
          value = CASE WHEN sleek_cache.expires > ${at} THEN CAST(CAST(sleek_cache.value AS INTEGER) + 1 AS TEXT) ELSE '1' END,
          expires = CASE WHEN sleek_cache.expires > ${at} THEN sleek_cache.expires ELSE excluded.expires END
        RETURNING value, expires`,
      ).pipe(
        Effect.map(([row]) => ({ count: Number(row!.value), resetAt: Number(row!.expires) })),
        Effect.orDie,
      ),
  }
  return store
})

/** `Cache` in the app's database, shared by every process on it. */
export const databaseCache: Layer.Layer<Cache, never, Db> = Layer.effect(
  Cache,
  Effect.map(Effect.orDie(databaseStore), makeCache),
)
