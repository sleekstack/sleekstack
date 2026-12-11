import { sqlite } from '@sleekstack/db'
import { Duration, Effect, Layer, Option, Schema } from 'effect'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import { Cache, cached, databaseCache, invalidate, memoryCache, rateLimit, revalidatePath } from '../index'

const stores = [
  ['memory', memoryCache],
  ['database', databaseCache.pipe(Layer.provide(sqlite({ filename: ':memory:' })), Layer.orDie)],
] as const

describe.each(stores)('%s cache', (_, layer) => {
  const run = <A>(effect: Effect.Effect<A, never, Cache>) =>
    Effect.runPromise(Effect.provide(effect, Layer.merge(layer, TestClock.layer())))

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
})
