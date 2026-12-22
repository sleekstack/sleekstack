import { Effect, Fiber, Stream } from 'effect'
import { expect } from 'vitest'
import { Realtime, sse, type RealtimeService, type SubscribeOptions } from '../index'

export const driverContract = (receiver: RealtimeService, sender: RealtimeService, options?: SubscribeOptions) =>
  Effect.scoped(
    Effect.gen(function* () {
      const channel = crypto.randomUUID()
      const first = yield* receiver.subscribe(channel, options)
      const second = yield* receiver.subscribe(channel)
      const collect = (stream: Stream.Stream<string>) => Stream.runCollect(Stream.take(stream, 2))
      const a = yield* Effect.forkChild(collect(first))
      const b = yield* Effect.forkChild(collect(second))
      const raw = yield* sse(channel).pipe(Effect.provideService(Realtime, receiver))
      const reader = raw.body!.pipeThrough(new TextDecoderStream()).getReader()
      yield* Effect.addFinalizer(() => Effect.promise(() => reader.cancel()))
      expect((yield* Effect.promise(() => reader.read())).value).toBe(': open\n\n')
      yield* sender.publish(channel + '0', 9)
      yield* receiver.publish(channel, 0)
      expect((yield* Effect.promise(() => reader.read())).value).toBe('data: 0\n\n')
      yield* Effect.promise(() => reader.cancel())
      yield* sender.publish(channel, 2)
      expect(yield* Fiber.join(a)).toEqual(['0', '2'])
      expect(yield* Fiber.join(b)).toEqual(['0', '2'])
    }),
  )
