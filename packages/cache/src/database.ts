import { Db } from '@sleekstack/db'
import { Clock, Duration, Effect, Layer, Option, Schedule } from 'effect'
import type { SqlError } from 'effect/sql/SqlError'
import { Cache, type CacheStore, makeCache, pagePathTag, publishCurrent, sameRevision } from './cache.js'
import { liveOwner, ownership } from './ownership.js'

const retryLocked = <A, R>(effect: Effect.Effect<A, SqlError, R>) =>
  Effect.retry(effect, {
    while: (error: SqlError) => error.reason._tag === 'LockTimeoutError',
    schedule: Schedule.exponential('1 millis'),
    times: 7,
  })

const TABLES = [
  `CREATE TABLE IF NOT EXISTS sleek_page_generations (tag TEXT PRIMARY KEY, generation BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sleek_page_versions (key TEXT PRIMARY KEY, writes BIGINT NOT NULL, owner TEXT)`,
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
  yield* Effect.forEach(TABLES, (table) => sql.unsafe(table).pipe(retryLocked), { discard: true })
  const now = Clock.currentTimeMillis
  const write = (key: string, value: string, expires: number, tags: ReadonlyArray<string>) =>
    Effect.gen(function* () {
      yield* sql`DELETE FROM sleek_cache_tags WHERE key = ${key}`
      yield* sql`INSERT INTO sleek_cache (key, value, expires) VALUES (${key}, ${value}, ${expires})
        ON CONFLICT (key) DO UPDATE SET value = excluded.value, expires = excluded.expires`
      for (const tag of new Set(tags)) yield* sql`INSERT INTO sleek_cache_tags (tag, key) VALUES (${tag}, ${key})`
    })
  // A write first avoids upgrading a SQLite read transaction. Postgres locks the same rows in order.
  const generation = (tag: string, delta: number) => sql`
    INSERT INTO sleek_page_generations (tag, generation) VALUES (${tag}, ${delta})
    ON CONFLICT (tag) DO UPDATE SET generation = sleek_page_generations.generation + excluded.generation`
  const snapshot = (variant: string, pathTag: string, lock = false) =>
    Effect.gen(function* () {
      if (lock) {
        yield* generation('page', 0)
        yield* generation(pathTag, 0)
        yield* sql`INSERT INTO sleek_page_versions (key, writes) VALUES (${variant}, 0)
        ON CONFLICT (key) DO NOTHING`
      }
      const [row] = yield* sql<{
        g: number
        p: number
        writes: number
        owner: string | null
        value: string | null
        expires: number | null
      }>`
      SELECT g.generation AS g, p.generation AS p, v.writes, v.owner, CASE WHEN ${lock ? 1 : 0} = 0 THEN c.value END AS value, c.expires FROM (SELECT 1) AS seed
      LEFT JOIN sleek_page_generations g ON g.tag = 'page'
      LEFT JOIN sleek_page_generations p ON p.tag = ${pathTag}
      LEFT JOIN sleek_page_versions v ON v.key = ${variant}
      LEFT JOIN sleek_cache c ON c.key = ${variant}`
      const revision = {
        variant,
        pathTag,
        global: Number(row?.g ?? 0),
        path: Number(row?.p ?? 0),
        sequence: Number(row?.writes ?? 0),
      }
      const at = yield* now
      return {
        revision,
        at,
        owner: liveOwner(row?.owner ? JSON.parse(row.owner) : undefined, revision, at),
        copy: Option.fromNullishOr(Number(row?.expires) > at ? row?.value : undefined),
      }
    })
  // shortcut: an expired row is dropped only when its key is set again; prune the table on a schedule once jobs exist.
  const store: CacheStore = {
    pageVersions: {
      // Do not retry a transaction after the filesystem callback has run.
      publish: (revisions, rename) =>
        Effect.gen(function* () {
          const tags = ['page', ...new Set(revisions.map((r) => r.pathTag).sort())]
          for (const tag of tags) yield* generation(tag, 0)
          const rows = yield* sql<{
            tag: string
            generation: number
          }>`SELECT tag, generation FROM sleek_page_generations WHERE ${sql.in('tag', tags)}`
          const values = new Map(rows.map((row) => [row.tag, Number(row.generation)]))
          return publishCurrent(revisions, (tag) => values.get(tag) ?? NaN, rename)
        }).pipe(sql.withTransaction, Effect.orDie),
      ...ownership((key, pathTag, decide) =>
        Effect.gen(function* () {
          const current = yield* snapshot(key, pathTag, true)
          const change = decide(current.revision, current.owner, current.at)
          if (change.owner !== undefined) {
            const owner = change.owner === null ? null : JSON.stringify(change.owner)
            yield* sql`UPDATE sleek_page_versions SET owner = ${owner} WHERE key = ${key}`
          }
          return change.result
        }).pipe(sql.withTransaction, retryLocked, Effect.orDie),
      ),
      read: (key, tags) =>
        snapshot(key, pagePathTag(tags)).pipe(
          retryLocked,
          Effect.map(({ revision, copy, owner }) => ({ revision, copy, leaseExpiry: owner?.leaseExpiry })),
          Effect.orDie,
        ),
      commit: (key, expected, copy, owner) =>
        Effect.gen(function* () {
          const current = yield* snapshot(key, expected.pathTag, true)
          if (!sameRevision(expected, current.revision) || !(copy.hardUntil > current.at)) return false
          if (owner && current.owner?.token !== owner.token) return false
          yield* write(key, copy.value, copy.hardUntil, ['page', expected.pathTag])
          yield* sql`UPDATE sleek_page_versions SET writes = writes + 1, owner = NULL WHERE key = ${key}`
          return true
        }).pipe(sql.withTransaction, retryLocked, Effect.orDie),
    },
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
        yield* write(key, value, expires, tags)
      }).pipe(sql.withTransaction, Effect.orDie),
    delete: (key) => Effect.orDie(sql`DELETE FROM sleek_cache WHERE key = ${key}`),
    invalidate: (tag) =>
      Effect.gen(function* () {
        if (tag === 'page') yield* generation(tag, 1)
        else if (tag.startsWith('page:')) {
          yield* generation('page', 0)
          yield* generation(tag, 1)
        }
        yield* sql`DELETE FROM sleek_cache WHERE key IN (SELECT key FROM sleek_cache_tags WHERE tag = ${tag})`
      }).pipe(sql.withTransaction, retryLocked, Effect.orDie),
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
