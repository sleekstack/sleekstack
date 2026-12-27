import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Db, sqlite } from '@sleekstack/db'
import { Context, Deferred, Duration, Effect, Fiber, Layer, Option, Schema } from 'effect'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import {
  Cache,
  cached,
  databaseCache,
  databaseStore,
  invalidate,
  memoryCache,
  RateLimits,
  rateLimit,
  revalidatePath,
} from '../index'

const tags = ['page', 'page:/'] as const
const copy = (value: string) => ({ value, hardUntil: 90_000 })

const stores = [
  ['memory', memoryCache],
  ['database', databaseCache.pipe(Layer.provide(sqlite({ filename: ':memory:' })), Layer.orDie)],
] as const

describe.each(stores)('%s cache', (_, layer) => {
  const run = <A>(effect: Effect.Effect<A, never, Cache>) =>
    Effect.runPromise(Effect.provide(effect, Layer.merge(layer, TestClock.layer())))

  it('only one concurrent replacement wins and expiry does not reset its sequence', () =>
    run(
      Effect.gen(function* () {
        const cache = yield* Cache
        const pages = cache.pageVersions!
        const { revision, copy: absent } = yield* pages.read('home', tags)
        expect(absent).toEqual(Option.none())
        expect(revision).toMatchObject({ global: 0, path: 0, sequence: 0 })
        const results = yield* Effect.forEach(['a', 'b'], (value) => pages.commit('home', revision, copy(value)), {
          concurrency: 'unbounded',
        })
        expect([...results].sort()).toEqual([false, true])
        const winner = Option.some(results[0] ? 'a' : 'b')
        expect((yield* pages.read('home', tags)).copy).toEqual(winner)
        expect(yield* cache.get('home')).toEqual(winner)
        yield* TestClock.adjust('90 seconds')
        const expired = yield* pages.read('home', tags)
        expect(expired.copy).toEqual(Option.none())
        expect(expired.revision.sequence).toBe(1)
        expect(yield* pages.commit('home', revision, { value: 'late', hardUntil: 100_000 })).toBe(false)
        expect(yield* pages.commit('home', expired.revision, copy('expired'))).toBe(false)
      }),
    ))

  it('invalidates absent and stored variants without changing unrelated paths', () =>
    run(
      Effect.gen(function* () {
        const pages = (yield* Cache).pageVersions!
        const home = yield* pages.read('home', tags)
        const french = yield* pages.read('fr/?q=1', tags)
        const travelTags = ['page', 'page:/tag/travel']
        const travel = yield* pages.read('travel', travelTags)
        yield* revalidatePath('/')
        expect(yield* pages.commit('home', home.revision, copy('late'))).toBe(false)
        expect(yield* pages.commit('travel', travel.revision, copy('kept'))).toBe(true)
        expect(yield* pages.commit('fr/?q=1', french.revision, copy('late'))).toBe(false)
        const next = yield* pages.read('home', tags)
        expect(next.revision).toMatchObject({ global: 0, path: 1, sequence: 0 })
        expect(yield* pages.commit('home', next.revision, copy('new'))).toBe(true)
        yield* revalidatePath('/')
        const empty = yield* pages.read('home', tags)
        expect(empty.copy).toEqual(Option.none())
        expect((yield* pages.read('travel', travelTags)).copy).toEqual(Option.some('kept'))
        yield* invalidate('page')
        expect((yield* pages.read('travel', travelTags)).copy).toEqual(Option.none())
        yield* invalidate('page')
        expect((yield* pages.read('home', tags)).revision).toMatchObject({ global: 2, path: 2, sequence: 1 })
        expect(yield* pages.commit('home', empty.revision, copy('late'))).toBe(false)
      }),
    ))

  it('elects one owner, renews before expiry and rejects old tokens at takeover', () =>
    run(
      Effect.gen(function* () {
        const pages = (yield* Cache).pageVersions!
        const { revision } = yield* pages.read('home', tags)
        const claims = yield* Effect.forEach(Array.from({ length: 10 }), () => pages.claim!('home', revision), {
          concurrency: 'unbounded',
        })
        expect(claims.filter((c) => c.status === 'busy')).toHaveLength(9)
        const first = claims.find((c) => c.status === 'owned')!.owner
        expect(first.leaseExpiry).toBe(30_000)
        yield* TestClock.adjust('20 seconds')
        expect(yield* pages.renew!(first)).toBe(true)
        yield* TestClock.adjust('10 seconds')
        expect((yield* pages.read('home', tags)).leaseExpiry).toBe(50_000)
        expect((yield* pages.claim!('home', revision)).status).toBe('busy')
        yield* TestClock.adjust('20 seconds')
        expect(yield* pages.renew!(first)).toBe(false)
        expect(yield* pages.commit('home', revision, copy('late'), first)).toBe(false)
        const next = yield* pages.claim!('home', revision)
        if (next.status !== 'owned') throw new Error('Expected takeover at expiry')
        expect(next.owner.token).not.toBe(first.token)
        yield* pages.release!(first)
        expect(yield* pages.renew!(first)).toBe(false)
        expect(yield* pages.commit('home', revision, copy('late'), first)).toBe(false)
        expect(yield* pages.commit('home', revision, copy('new'), next.owner)).toBe(true)
        expect((yield* pages.claim!('home', revision)).status).toBe('changed')
        expect((yield* pages.read('home', tags)).leaseExpiry).toBeUndefined()
      }),
    ))

  it('release permits retry and invalidation or forced replacement supersedes a live owner', () =>
    run(
      Effect.gen(function* () {
        const pages = (yield* Cache).pageVersions!
        const claim = (key: string) =>
          Effect.gen(function* () {
            const { revision } = yield* pages.read(key, tags)
            const result = yield* pages.claim!(key, revision)
            if (result.status !== 'owned') throw new Error('Expected ownership')
            return result.owner
          })
        const first = yield* claim('home')
        yield* pages.release!(first)
        const retry = yield* claim('home')
        const sibling = yield* claim('fr')
        expect(yield* pages.commit('home', retry.revision, copy('wrong'), sibling)).toBe(false)
        yield* revalidatePath('/')
        expect((yield* pages.read('home', tags)).leaseExpiry).toBeUndefined()
        expect(yield* pages.renew!(retry)).toBe(false)
        const current = yield* claim('home')
        yield* pages.release!(retry)
        expect(yield* pages.renew!(current)).toBe(true)
        expect(yield* pages.commit('home', current.revision, copy('forced'))).toBe(true)
        expect(yield* pages.renew!(current)).toBe(false)
        expect(yield* pages.commit('home', current.revision, copy('late'), current)).toBe(false)
        expect((yield* pages.read('home', tags)).copy).toEqual(Option.some('forced'))
      }),
    ))

  /** A counter read through the cache at `key`: how many times the effect actually ran. */
  const counter = () => {
    let runs = 0
    return (key = 'n', tags = ['things']) =>
      Effect.sync(() => ++runs).pipe(cached({ key, ttl: '1 minute', schema: Schema.Number, tags }))
  }

  it('cached runs the effect once per key until the entry expires', async () => {
    const read = counter()
    expect(
      await run(
        Effect.gen(function* () {
          const first = [yield* read(), yield* read(), yield* read('m')]
          yield* TestClock.adjust('61 seconds')
          return [...first, yield* read()]
        }),
      ),
    ).toEqual([1, 1, 2, 3])
  })

  it('invalidate drops the entries of a tag and keeps the rest', async () => {
    const read = counter()
    expect(
      await run(
        Effect.gen(function* () {
          yield* read('a', ['x'])
          yield* read('b', ['y'])
          yield* invalidate('x')
          return [yield* read('a', ['x']), yield* read('b', ['y'])]
        }),
      ),
    ).toEqual([3, 2])
  })

  it("revalidatePath drops the shared pages at those paths, every query string included (start's page tags)", async () => {
    expect(
      await run(
        Effect.gen(function* () {
          const cache = yield* Cache
          const keep = (key: string, path: string) => cache.set(key, key, Duration.minutes(1), ['page', `page:${path}`])
          yield* keep('page:/', '/')
          yield* keep('page:/?p=2', '/')
          yield* keep('page:/tag/a', '/tag/a')
          yield* revalidatePath('/')
          return yield* Effect.forEach(['page:/', 'page:/?p=2', 'page:/tag/a'], cache.get)
        }),
      ),
    ).toEqual([Option.none(), Option.none(), Option.some('page:/tag/a')])
  })

  it('an entry keeps its value type through the schema', async () => {
    const value = { at: new Date(0), tags: ['a'] }
    const schema = Schema.Struct({ at: Schema.DateFromString, tags: Schema.Array(Schema.String) })
    const read = Effect.succeed(value).pipe(cached({ key: 'v', ttl: '1 minute', schema }))
    expect(await run(Effect.andThen(read, read))).toEqual(value)
  })

  it('hit counts in a fixed window that the first hit opens', async () => {
    expect(
      await run(
        Effect.gen(function* () {
          const cache = yield* Cache
          const hit = () => Effect.map(cache.hit('ip', Duration.seconds(10)), (h) => [h.count, h.resetAt])
          const counts = [yield* hit(), yield* hit()]
          yield* TestClock.adjust('10 seconds')
          return [...counts, yield* hit()]
        }),
      ),
    ).toEqual([
      [1, 10_000],
      [2, 10_000],
      [1, 20_000],
    ])
  })
})

it('coordinates competing SQLite connections and rechecks revisions after lock contention', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sleek-cache-'))
  const connect = () => Layer.build(sqlite({ filename: join(dir, 'cache.db') })).pipe(Effect.map(Context.get(Db)))
  try {
    await Effect.runPromise(
      Effect.gen(function* () {
        const left = yield* connect()
        const right = yield* connect()
        // Both share this thread, so waiting in the driver would keep the other one from finishing.
        yield* right`PRAGMA busy_timeout = 0`
        expect(left).not.toBe(right)
        const a = yield* databaseStore.pipe(Effect.provideService(Db, left))
        const b = yield* databaseStore.pipe(Effect.provideService(Db, right))
        for (const tag of tags) {
          const before = yield* a.pageVersions!.read('de', tags)
          yield* b.invalidate(tag)
          const after = yield* b.pageVersions!.read('de', tags)
          expect(yield* b.pageVersions!.commit('de', after.revision, copy('Lake'))).toBe(true)
          expect(yield* a.pageVersions!.commit('de', before.revision, copy('River'))).toBe(false)
          expect(yield* a.get('de')).toEqual(Option.some('Lake'))
        }
        const { revision } = yield* a.pageVersions!.read('home', tags)
        const claims = yield* Effect.forEach([a, b], (store) => store.pageVersions!.claim!('home', revision), {
          concurrency: 'unbounded',
        })
        expect(claims.map((c) => c.status).sort()).toEqual(['busy', 'owned'])
        const owner = claims.find((c) => c.status === 'owned')!.owner
        const locked = yield* Deferred.make<void>()
        const unlock = yield* Deferred.make<void>()
        const invalidation = yield* left
          .withTransaction(
            Effect.gen(function* () {
              yield* a.invalidate('page:/')
              yield* Deferred.succeed(locked, undefined)
              yield* Deferred.await(unlock)
            }),
          )
          .pipe(Effect.forkChild)
        yield* Deferred.await(locked)
        const attempt = yield* b.pageVersions!.commit('home', revision, copy('late'), owner).pipe(Effect.forkChild)
        yield* Effect.yieldNow
        yield* Deferred.succeed(unlock, undefined)
        yield* Fiber.join(invalidation)
        yield* TestClock.adjust('1 second')
        expect(yield* Fiber.join(attempt)).toBe(false)
        const fresh = yield* b.pageVersions!.read('home', tags)
        expect(fresh.leaseExpiry).toBeUndefined()
        const results = yield* Effect.forEach(
          [a, b],
          (store) => store.pageVersions!.commit('home', fresh.revision, copy('new')),
          {
            concurrency: 'unbounded',
          },
        )
        expect([...results].sort()).toEqual([false, true])
        expect(yield* a.get('home')).toEqual(Option.some('new'))
      }).pipe(Effect.scoped, Effect.provide(TestClock.layer())),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('rateLimit', () => {
  it('fails past the limit with the seconds left in the window, and allows again after it', async () => {
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const login = () => Effect.result(rateLimit({ key: 'login:ann', limit: 2, window: '1 minute' }))
        const first = [yield* login(), yield* login()]
        yield* TestClock.adjust('15 seconds')
        const blocked = yield* login()
        yield* TestClock.adjust('45 seconds')
        return [...first, blocked, yield* login()].map((e) => (e._tag === 'Failure' ? e.failure.retryAfter : 'ok'))
      }).pipe(Effect.provide(Layer.merge(memoryCache, TestClock.layer()))),
    )
    expect(result).toEqual(['ok', 'ok', 45, 'ok'])
  })

  it('limits only the named actions of a Policy, by action and key', async () => {
    const Limits = RateLimits({ create: { limit: 1, window: '1 minute', key: Effect.succeed('ann') } })
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const policy = new Limits()
        const hit = (action: string) => Effect.result(policy.authorize(action))
        return [yield* hit('create'), yield* hit('list'), yield* hit('list'), yield* hit('create')].map((e) =>
          e._tag === 'Failure' ? e.failure._tag : 'ok',
        )
      }).pipe(Effect.provide(Layer.merge(memoryCache, TestClock.layer()))),
    )
    expect(result).toEqual(['ok', 'ok', 'ok', 'TooManyRequests'])
  })
})
