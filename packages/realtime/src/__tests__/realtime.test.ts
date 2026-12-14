import { Effect, Fiber, Schema, Stream } from 'effect'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { follow, memoryRealtime, publish, Realtime, sse } from '../index'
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
