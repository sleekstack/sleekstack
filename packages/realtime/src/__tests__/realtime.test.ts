import { Deferred, Effect, Fiber, Layer, Schema, Stream, type Scope } from 'effect'
import { TestClock } from 'effect/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { follow, memoryRealtime, publish, Realtime, sse, type SseOptions } from '../index'
import { driverContract } from './contract'

it('memory delivers numeric JSON to exact followers and keeps raw SSE unchanged', () =>
  Effect.runPromise(Effect.flatMap(Realtime, (r) => driverContract(r, r)).pipe(Effect.provide(memoryRealtime))))

const decoder = new TextDecoder()
const read = async (reader: ReadableStreamDefaultReader<Uint8Array>) => decoder.decode((await reader.read()).value)

describe('sse', () => {
  it('streams what is published on its channel while it is open, and lets go when the client leaves', async () => {
    await Effect.runPromise(
      Effect.gen(function* () {
        const response = yield* sse('room:1', { heartbeat: '10 millis' })
        expect(response.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
        const reader = response.body!.getReader()
        expect(yield* Effect.promise(() => read(reader))).toBe(': open\n\n')
        yield* publish('room:2', 'elsewhere')
        yield* publish('room:1', { n: 1 })
        expect(yield* Effect.promise(() => read(reader))).toBe('data: {"n":1}\n\n')
        expect(yield* Effect.promise(() => read(reader))).toBe(': ping\n\n')
        yield* Effect.promise(() => reader.cancel())
        yield* publish('room:1', { n: 2 }) // no follower left: dropped
      }).pipe(Effect.provide(memoryRealtime)),
    )
  })
})

const runMemory = (test: Effect.Effect<void, never, Realtime | Scope.Scope>) =>
  Effect.runPromise(test.pipe(Effect.scoped, Effect.provide(Layer.merge(memoryRealtime, TestClock.layer()))))

const openSnapshot = (channel: string, snapshot: Effect.Effect<number>, options: SseOptions = {}) =>
  Effect.gen(function* () {
    const response = yield* sse(channel, { snapshot, ...options })
    const reader = response.body!.getReader()
    const cancel = Effect.promise(() => reader.cancel())
    yield* Effect.addFinalizer(() => cancel)
    const next = Effect.promise(() => read(reader))
    expect(yield* next).toBe(': open\n\n')
    return { next, cancel }
  })

describe('snapshot SSE', () => {
  it('retains a publication during the initial memory read and interrupts a blocked refresh on cancel', () =>
    runMemory(
      Effect.gen(function* () {
        const started = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        const refreshing = yield* Deferred.make<void>()
        const interrupted = yield* Deferred.make<void>()
        const snapshot = Effect.gen(function* () {
          if (yield* Deferred.succeed(started, undefined)) {
            yield* Deferred.await(release)
            return 1
          }
          return yield* Effect.andThen(Deferred.succeed(refreshing, undefined), Effect.never).pipe(
            Effect.onInterrupt(() => Deferred.succeed(interrupted, undefined)),
          )
        })
        const stream = yield* openSnapshot('notifications:1', snapshot)
        yield* Deferred.await(started)
        yield* publish('notifications:1', 3)
        yield* Deferred.succeed(release, undefined)
        expect(yield* stream.next).toBe('data: 1\n\n')
        yield* Deferred.await(refreshing)
        yield* stream.cancel
        yield* Deferred.await(interrupted)
      }),
    ))

  it('coalesces publications, readiness and a timer during the first read into one trailing read', () =>
    runMemory(
      Effect.gen(function* () {
        const memory = yield* Realtime
        const started = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        let ready: Effect.Effect<void> | undefined
        let count = 1
        const reads: number[] = []
        const snapshot = Effect.gen(function* () {
          const value = count
          reads.push(value)
          if (reads.length === 1) {
            yield* Deferred.succeed(started, undefined)
            yield* Deferred.await(release)
          }
          return value
        })
        const stream = yield* openSnapshot('notifications:1', snapshot, { refreshInterval: '1 second' }).pipe(
          Effect.provideService(Realtime, {
            ...memory,
            subscribe: (channel, options) => {
              ready = options?.onReady
              return memory.subscribe(channel)
            },
          }),
        )
        yield* Deferred.await(started)
        count = 2
        yield* publish('notifications:1', 3)
        yield* publish('notifications:1', 3)
        yield* ready!
        yield* TestClock.adjust('1 second')
        expect(reads).toEqual([1])
        yield* Deferred.succeed(release, undefined)
        expect(yield* stream.next).toBe('data: 1\n\n')
        expect(yield* stream.next).toBe('data: 2\n\n')
        yield* TestClock.adjust(0)
        expect(reads).toEqual([1, 2])

        yield* publish('notifications:1', 3)
        yield* TestClock.adjust(0)
        expect(reads).toEqual([1, 2, 2])
        count = 0
        yield* ready!
        expect(yield* stream.next).toBe('data: 0\n\n')
      }),
    ))

  it('repairs publisher-only loss after 30 seconds and stops polling on cancellation', () =>
    runMemory(
      Effect.gen(function* () {
        let count = 0
        const snapshot = vi.fn(() => count)
        const stream = yield* openSnapshot('notifications:1', Effect.sync(snapshot), { heartbeat: '20 seconds' })
        expect(yield* stream.next).toBe('data: 0\n\n')
        count = 1
        yield* TestClock.adjust('20 seconds')
        expect(yield* stream.next).toBe(': ping\n\n')
        yield* TestClock.adjust(9999)
        expect(snapshot).toHaveBeenCalledTimes(1)
        yield* TestClock.adjust(1)
        expect(yield* stream.next).toBe('data: 1\n\n')
        yield* stream.cancel
        yield* TestClock.adjust('1 minute')
        expect(snapshot).toHaveBeenCalledTimes(2)
      }),
    ))

  it.each(['initial', 'refresh'])('ends the response on %s read failure instead of sending zero', (phase) =>
    runMemory(
      Effect.gen(function* () {
        let failed = phase === 'initial'
        const snapshot = Effect.suspend(() => (failed ? Effect.die('read failed') : Effect.succeed(2)))
        const stream = yield* openSnapshot('notifications:1', snapshot)
        if (!failed) {
          expect(yield* stream.next).toBe('data: 2\n\n')
          failed = true
          yield* publish('notifications:1', 0)
        }
        expect(yield* stream.next).toBe('')
      }),
    ),
  )

  it('fans out only to current memory followers and reads fresh state on reconnect without a publish', () =>
    runMemory(
      Effect.gen(function* () {
        let count = 0
        const first = vi.fn(() => count)
        const other = vi.fn(() => 4)
        const a = yield* openSnapshot('notifications:1', Effect.sync(first))
        const b = yield* openSnapshot(
          'notifications:1',
          Effect.sync(() => count),
        )
        const c = yield* openSnapshot('notifications:10', Effect.sync(other))
        expect(yield* a.next).toBe('data: 0\n\n')
        expect(yield* b.next).toBe('data: 0\n\n')
        expect(yield* c.next).toBe('data: 4\n\n')
        count = 1
        yield* publish('notifications:1', 9)
        expect(yield* a.next).toBe('data: 1\n\n')
        expect(yield* b.next).toBe('data: 1\n\n')
        yield* a.cancel
        count = 0
        yield* publish('notifications:1', 1)
        expect(yield* b.next).toBe('data: 0\n\n')
        expect(first).toHaveBeenCalledTimes(2)
        expect(other).toHaveBeenCalledTimes(1)
        count = 2
        const reopened = yield* openSnapshot('notifications:1', Effect.sync(first))
        expect(yield* reopened.next).toBe('data: 2\n\n')
      }),
    ))
})

describe('follow', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is empty without EventSource (on the server)', async () => {
    expect(await Effect.runPromise(Stream.runCollect(follow('/live', Schema.Number)))).toEqual([])
  })

  it('decodes each message of the EventSource, drops a bad one, and closes it when done', async () => {
    const sources: Array<{ url: string; onmessage?: (e: { data: string }) => void; closed: boolean }> = []
    vi.stubGlobal(
      'EventSource',
      class {
        url: string
        closed = false
        onmessage?: (e: { data: string }) => void
        constructor(url: string) {
          this.url = url
          sources.push(this)
        }
        close() {
          this.closed = true
        }
      },
    )
    const values = await Effect.runPromise(
      Effect.gen(function* () {
        const fiber = yield* Effect.forkChild(Stream.runCollect(Stream.take(follow('/live', Schema.Number), 2)))
        yield* Effect.yieldNow
        const source = sources[0]!
        for (const data of ['1', '"x"', '2']) source.onmessage!({ data })
        return yield* Fiber.join(fiber)
      }),
    )
    expect(values).toEqual([1, 2])
    expect(sources.map((s) => [s.url, s.closed])).toEqual([['/live', true]])
  })
})
