import { Clock, Duration, Effect, Layer, Option } from 'effect'
import { Cache, type CacheStore, makeCache } from './cache.js'

interface Entry {
  readonly value: string
  readonly expires: number
  readonly tags: ReadonlyArray<string>
}

/** A `CacheStore` in this process's memory, timed by the Effect `Clock`. */
export const memoryStore = (): CacheStore => {
  // shortcut: an expired entry is dropped only when its key is read or set; bound the map if keys are unbounded.
  const entries = new Map<string, Entry>()
  const live = (key: string, now: number) => {
    const entry = entries.get(key)
    if (entry && entry.expires > now) return entry
    entries.delete(key)
    return undefined
  }
  return {
    get: (key) => Effect.map(Clock.currentTimeMillis, (now) => Option.fromNullishOr(live(key, now)?.value)),
    set: (key, value, ttl, tags) =>
      Effect.map(Clock.currentTimeMillis, (now) => {
        entries.set(key, { value, expires: now + Duration.toMillis(ttl), tags })
      }),
    delete: (key) => Effect.sync(() => entries.delete(key)),
    invalidate: (tag) =>
      Effect.sync(() => {
        for (const [key, entry] of entries) if (entry.tags.includes(tag)) entries.delete(key)
      }),
    hit: (key, window) =>
      Effect.map(Clock.currentTimeMillis, (now) => {
        const open = live(key, now)
        const entry = {
          value: String(open ? Number(open.value) + 1 : 1),
          expires: open ? open.expires : now + Duration.toMillis(window),
          tags: [],
        }
        entries.set(key, entry)
        return { count: Number(entry.value), resetAt: entry.expires }
      }),
  }
}

/** `Cache` in this process's memory: lost on restart and not shared between processes. */
export const memoryCache: Layer.Layer<Cache> = Layer.sync(Cache, () => makeCache(memoryStore()))
