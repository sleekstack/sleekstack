import { Effect, Fiber, Queue, Semaphore, type Scope, Stream } from 'effect'
import type { SqlError } from 'effect/sql/SqlError'
import type { RealtimeService } from './realtime.js'
import { traceRealtime } from './trace.js'

const topic = 'sleek_realtime_v1'
const fits = (value: string) => Buffer.byteLength(value, 'utf8') < 8000
const invalid = Effect.logWarning('Rejected invalid or oversized realtime envelope')

interface Transport {
  listen(channel: string): Effect.Effect<Queue.Dequeue<{ readonly payload: string }, SqlError>, SqlError, Scope.Scope>
  notify(channel: string, payload: string): Effect.Effect<void, SqlError>
}

interface Follower {
  channel: string
  queue: Queue.Queue<string>
  ready: Effect.Effect<void>
}

const decode = (payload: string) => {
  if (!fits(payload)) return
  try {
    const { v, channel, json } = JSON.parse(payload)
    if (v !== 1 || typeof channel !== 'string' || typeof json !== 'string') return
    JSON.parse(json)
    return { channel, json }
  } catch {
    return
  }
}

export const makeBroker = (pg: Transport): Effect.Effect<RealtimeService, never, Scope.Scope> =>
  Effect.gen(function* () {
    const scope = yield* Effect.scope
    const followers = new Set<Follower>()
    const lock = Semaphore.makeUnsafe(1).withPermits(1)
    let listener: Fiber.Fiber<void> | undefined
    let confirmed = false

    const listen = Effect.gen(function* () {
      let delay = 1000
      const attempt = Effect.gen(function* () {
        const messages = yield* pg.listen(topic)
        traceRealtime(topic, 'listening')
        delay = 1000
        confirmed = true
        for (const follower of [...followers]) {
          if (followers.has(follower)) yield* follower.ready
        }
        while (true) {
          const message = decode((yield* Queue.take(messages)).payload)
          if (!message) {
            yield* invalid
            continue
          }
          for (const follower of followers) {
            if (follower.channel === message.channel) Queue.offerUnsafe(follower.queue, message.json)
          }
        }
      }).pipe(
        // Stop confirming new followers before the failed session starts closing.
        Effect.ensuring(
          Effect.sync(() => {
            confirmed = false
          }),
        ),
        Effect.scoped,
        Effect.catch(() => Effect.logWarning('Realtime listener unavailable')),
      )
      while (true) {
        yield* attempt
        yield* Effect.sleep(delay)
        delay = Math.min(delay * 2, 30000)
      }
    })

    const service: RealtimeService = {
      publish: (channel, data) =>
        Effect.suspend(() => {
          let payload: string
          try {
            const json = JSON.stringify(data)
            if (json === undefined || typeof channel !== 'string') return invalid
            payload = JSON.stringify({ v: 1, channel, json })
          } catch {
            return invalid
          }
          if (!fits(payload)) return invalid
          return pg.notify(topic, payload).pipe(
            Effect.timeout('2 seconds'),
            Effect.tap(() => Effect.sync(() => traceRealtime(channel, 'published'))),
            Effect.catch(() => Effect.logWarning('Realtime publication failed')),
          )
        }),
      subscribe: (channel, options) =>
        Effect.gen(function* () {
          const queue = yield* Queue.unbounded<string>()
          const follower = { channel, queue, ready: options?.onReady ?? Effect.void }
          const ready = yield* Effect.acquireRelease(
            lock(
              Effect.gen(function* () {
                followers.add(follower)
                const active = confirmed
                if (!listener) listener = yield* Effect.forkIn(listen, scope)
                return active
              }),
            ),
            () =>
              lock(
                Effect.gen(function* () {
                  followers.delete(follower)
                  yield* Queue.shutdown(queue)
                  if (!followers.size && listener) {
                    yield* Fiber.interrupt(listener)
                    listener = undefined
                  }
                }),
              ),
          )
          if (ready) yield* follower.ready
          return Stream.fromQueue(queue)
        }),
    }
    return service
  })
