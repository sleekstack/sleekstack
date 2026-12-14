import { Clock, Duration, Effect, Layer, Option } from 'effect'
import {
  Cache,
  type CacheStore,
  makeCache,
  pagePathTag,
  publishCurrent,
  type RefreshOwner,
  sameRevision,
} from './cache.js'
import { liveOwner, ownership } from './ownership.js'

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
  const generations = new Map<string, number>()
  const owners = new Map<string, RefreshOwner>()
  const sequences = new Map<string, number>()
  const revision = (variant: string, pathTag: string) => ({
    variant,
    pathTag,
    global: generations.get('page') ?? 0,
    path: generations.get(pathTag) ?? 0,
    sequence: sequences.get(variant) ?? 0,
  })
  return {
    pageVersions: {
      publish: (revisions, rename) =>
        Effect.sync(() => publishCurrent(revisions, (tag) => generations.get(tag) ?? 0, rename)),
      ...ownership((key, pathTag, decide) =>
        Effect.map(Clock.currentTimeMillis, (now) => {
          const current = revision(key, pathTag)
          const change = decide(current, liveOwner(owners.get(key), current, now), now)
          if (change.owner === null) owners.delete(key)
          else if (change.owner) owners.set(key, change.owner)
          return change.result
        }),
      ),
      read: (key, tags) =>
        Effect.map(Clock.currentTimeMillis, (now) => {
          const current = revision(key, pagePathTag(tags))
          return {
            copy: Option.fromNullishOr(live(key, now)?.value),
            revision: current,
            leaseExpiry: liveOwner(owners.get(key), current, now)?.leaseExpiry,
          }
        }),
      commit: (key, expected, copy, owner) =>
        Effect.map(Clock.currentTimeMillis, (now) => {
          const current = revision(key, expected.pathTag)
          if (!sameRevision(expected, current) || !(copy.hardUntil > now)) return false
          if (owner && liveOwner(owners.get(key), current, now)?.token !== owner.token) return false
          owners.delete(key)
          entries.set(key, { value: copy.value, expires: copy.hardUntil, tags: ['page', expected.pathTag] })
          sequences.set(key, expected.sequence + 1)
          return true
        }),
    },
    get: (key) => Effect.map(Clock.currentTimeMillis, (now) => Option.fromNullishOr(live(key, now)?.value)),
    set: (key, value, ttl, tags) =>
      Effect.map(Clock.currentTimeMillis, (now) => {
        entries.set(key, { value, expires: now + Duration.toMillis(ttl), tags })
      }),
    delete: (key) => Effect.sync(() => entries.delete(key)),
    invalidate: (tag) =>
      Effect.sync(() => {
        if (tag === 'page' || tag.startsWith('page:')) generations.set(tag, (generations.get(tag) ?? 0) + 1)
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
