import { channel } from 'node:diagnostics_channel'
import { PgClient } from '@effect/sql-pg'
import { Realtime, sse } from '../index'
import { Cause, Context, Deferred, Effect, Exit, Fiber, Layer, Logger, Queue, Redacted, Stream } from 'effect'
import { ConnectionError, SqlError } from 'effect/sql/SqlError'
import { TestClock } from 'effect/testing'
import { expect, it } from 'vitest'
import { makeBroker } from '../broker'
import { postgresRealtime } from '../postgres'
import { driverContract } from './contract'

const topic = 'sleek_realtime_v1'
const envelope = (channel: string, json: string) => JSON.stringify({ v: 1, channel, json })

it('rejects invalid URLs as sanitized typed startup errors', async () => {
  const result = await Effect.runPromise(
    Effect.scoped(Layer.build(postgresRealtime({ url: Redacted.make('https://secret@invalid') }))).pipe(Effect.flip),
  )
  expect(result._tag).toBe('ConfigError')
  expect(String(result)).not.toContain('secret')
})

it('checks both JSON levels and the encoded byte limit before routing or notifying', () =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const sent: string[] = []
        const incoming = yield* Queue.unbounded<{ payload: string }>()
        const broker = yield* makeBroker({
          listen: () => Effect.succeed(incoming),
          notify: (name, payload) =>
            Effect.sync(() => {
              expect(name).toBe(topic)
              sent.push(payload)
            }),
        })
        const stream = yield* broker.subscribe('bell')
        const size = 7999 - Buffer.byteLength(envelope('bell', JSON.stringify('')))
        const value = 'é'.repeat(Math.floor(size / 2)) + 'a'.repeat(size % 2)
        yield* broker.publish('bell', value)
        yield* broker.publish('bell', value + 'a')
        yield* broker.publish('bell', undefined)
        yield* broker.publish('bell', 1n)
        expect(sent).toEqual([envelope('bell', JSON.stringify(value))])
        for (const payload of [
          '{',
          'null',
          '{"v":2,"channel":"bell","json":"3"}',
          '{"v":1,"channel":"bell","json":3}',
          envelope('bell', '{'),
          envelope('bell', JSON.stringify(value + 'a')),
          envelope('bell', '0'),
        ]) {
          yield* Queue.offer(incoming, { payload })
        }
        expect(yield* Stream.runCollect(Stream.take(stream, 1))).toEqual(['0'])
      }),
    ),
  ))

it('starts one listener on demand, confirms only active followers and stops at the last cancellation', () =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const confirmed = yield* Deferred.make<void>()
        const active = yield* Deferred.make<void>()
        const messages = yield* Queue.unbounded<{ payload: string }>()
        let starts = 0,
          stops = 0,
          retired = 0
        const service = yield* makeBroker({
          listen: (name) =>
            Effect.gen(function* () {
              expect(name).toBe(topic)
              starts++
              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  stops++
                }),
              )
              yield* Deferred.await(confirmed)
              return messages
            }),
          notify: (_, payload) => Queue.offer(messages, { payload }).pipe(Effect.asVoid),
        })
        yield* service.publish('other', 0)
        expect(starts).toBe(0)
        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* service.subscribe('bell', { onReady: Deferred.succeed(active, undefined).pipe(Effect.asVoid) })
            yield* Effect.scoped(
              service.subscribe('bell', {
                onReady: Effect.sync(() => {
                  retired++
                }),
              }),
            )
            expect(yield* Deferred.isDone(active)).toBe(false)
            yield* Deferred.succeed(confirmed, undefined)
            yield* Deferred.await(active)
            yield* driverContract(service, service)
            expect([starts, stops, retired]).toEqual([1, 0, 0])
          }),
        )
        expect(stops).toBe(1)
      }),
    ).pipe(Effect.timeout('3 seconds')),
  ))

it('traces an idle confirmation refresh before a publication reads the saved count', async () => {
  const events: unknown[] = []
  const diagnostics = channel('sleekstack.realtime')
  const record = (event: unknown) => events.push(event)
  diagnostics.subscribe(record)
  try {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const messages = yield* Queue.unbounded<{ payload: string }>()
          const confirmed = yield* Deferred.make<void>()
          const service = yield* makeBroker({
            listen: () => Effect.as(Deferred.await(confirmed), messages),
            notify: (_, payload) => Queue.offer(messages, { payload }).pipe(Effect.asVoid),
          })
          let count = 1
          const response = yield* sse('bell', { snapshot: Effect.sync(() => count) }).pipe(
            Effect.provideService(Realtime, service),
          )
          const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
          yield* Effect.addFinalizer(() => Effect.promise(() => reader.cancel()))
          const next = Effect.promise(() => reader.read())
          expect((yield* next).value).toBe(': open\n\n')
          expect((yield* next).value).toBe('data: 1\n\n')
          yield* Deferred.succeed(confirmed, undefined)
          yield* Effect.promise(() => expect.poll(() => events.length).toBe(7))
          count = 2
          yield* service.publish('bell', 99)
          expect((yield* next).value).toBe('data: 2\n\n')
        }),
      ).pipe(Effect.timeout('3 seconds')),
    )
    expect(events).toContainEqual({ channel: topic, event: 'listening' })
    expect(events).toContainEqual({ channel: 'bell', event: 'published' })
    expect(
      events.filter(
        (e) => (e as { event: string }).event !== 'published' && (e as { event: string }).event !== 'listening',
      ),
    ).toEqual(
      ['initial', 'read:1', 'idle', 'ready', 'read:1', 'idle', 'publication', 'read:2', 'idle'].map((event) => ({
        channel: 'bell',
        event,
      })),
    )
  } finally {
    diagnostics.unsubscribe(record)
  }
})

const outage = new SqlError({ reason: new ConnectionError({ cause: 'private transport details' }) })

it('releases failed attempts, caps backoff and refreshes only active followers on confirmation', () =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const first = yield* Queue.unbounded<{ payload: string }, SqlError>()
        const recovered = yield* Queue.unbounded<{ payload: string }, SqlError>()
        const confirm = yield* Deferred.make<void>()
        const delays = [1000, 2000, 4000, 8000, 16000, 30000, 30000]
        let attempts = 0,
          released = 0,
          ready = 0,
          joined = 0,
          retired = 0
        const service = yield* makeBroker({
          listen: () =>
            Effect.gen(function* () {
              expect(released).toBe(attempts)
              attempts++
              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  released++
                }),
              )
              if (attempts === 1) return first
              if (attempts !== delays.length + 1) return yield* Effect.fail(outage)
              yield* Deferred.await(confirm)
              return recovered
            }),
          notify: () => Effect.void,
        })
        yield* Effect.scoped(
          Effect.gen(function* () {
            const stream = yield* service.subscribe('bell', {
              onReady: Effect.sync(() => {
                ready++
              }),
            })
            yield* TestClock.adjust(0)
            expect(ready).toBe(1)
            yield* Queue.fail(first, outage)
            yield* TestClock.adjust(0)
            expect(released).toBe(1)
            yield* service.subscribe('other', {
              onReady: Effect.sync(() => {
                joined++
              }),
            })
            yield* Effect.scoped(
              service.subscribe('bell', {
                onReady: Effect.sync(() => {
                  retired++
                }),
              }),
            )
            for (const [i, delay] of delays.entries()) {
              yield* TestClock.adjust(delay - 1)
              expect([attempts, released]).toEqual([i + 1, i + 1])
              yield* TestClock.adjust(1)
              expect(attempts).toBe(i + 2)
            }
            expect([ready, joined, retired]).toEqual([1, 0, 0])
            yield* Deferred.succeed(confirm, undefined)
            yield* Queue.offer(recovered, { payload: envelope('bell', '2') })
            expect(yield* Stream.runCollect(Stream.take(stream, 1))).toEqual(['2'])
            expect([ready, joined, retired]).toEqual([2, 1, 0])
            yield* Queue.fail(recovered, outage)
            yield* TestClock.adjust(999)
            expect(attempts).toBe(delays.length + 1)
            yield* TestClock.adjust(1)
            expect(attempts).toBe(delays.length + 2)
            expect(released).toBe(attempts)
          }),
        )
        yield* TestClock.adjust(60000)
        expect(attempts).toBe(delays.length + 2)
      }),
    ).pipe(Effect.provide(TestClock.layer())),
  ))

it('bounds publication at two seconds, sanitizes failures and preserves caller interruption without retry', async () => {
  const logs: unknown[] = []
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        let writes = 0,
          stopped = 0
        const service = yield* makeBroker({
          listen: () => Effect.never,
          notify: () =>
            Effect.suspend(() =>
              ++writes === 1
                ? Effect.fail(outage)
                : Effect.never.pipe(
                    Effect.onInterrupt(() =>
                      Effect.sync(() => {
                        stopped++
                      }),
                    ),
                  ),
            ),
        })
        const publish = service.publish('private channel', 'private data')
        yield* publish
        const slow = yield* Effect.forkChild(publish)
        yield* TestClock.adjust(1999)
        expect(slow.pollUnsafe()).toBeUndefined()
        yield* TestClock.adjust(1)
        expect(slow.pollUnsafe()).toEqual(Exit.void)
        const cancelled = yield* Effect.forkChild(publish)
        yield* TestClock.adjust(0)
        yield* Fiber.interrupt(cancelled)
        const exit = yield* Fiber.await(cancelled)
        expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true)
        yield* TestClock.adjust(60000)
        expect([writes, stopped]).toEqual([3, 2])
      }),
    ).pipe(
      Effect.provide(TestClock.layer()),
      Effect.provide(Logger.layer([Logger.make(({ message }) => logs.push(message))])),
    ),
  )
  expect(logs).toHaveLength(2)
  expect(JSON.stringify(logs)).not.toContain('private')
})

const url = process.env.CONDUIT_TEST_REALTIME_POSTGRES_URL

for (const action of ['resume', 'cancel']) {
  it.skipIf(!url)(
    `releases the isolated listener before re-LISTEN: ${action}`,
    () =>
      Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const id = crypto.randomUUID()
            const pool = (applicationName: string) =>
              Effect.map(
                Layer.build(PgClient.layer({ url: Redacted.make(url!), applicationName, maxConnections: 1 })),
                (context) => Context.get(context, PgClient.PgClient),
              )
            // Only LISTEN uses this pool. A separate session identifies and stops that backend.
            const web = yield* pool(id)
            const control = yield* pool(crypto.randomUUID())
            const retrying = yield* Deferred.make<void>()
            const resume = yield* Deferred.make<void>()
            const confirmations = yield* Queue.unbounded<number>()
            let attempts = 0,
              ready = 0
            const service = yield* makeBroker({
              listen: (name) =>
                Effect.gen(function* () {
                  if (++attempts > 1) {
                    yield* Deferred.succeed(retrying, undefined)
                    yield* Deferred.await(resume)
                  }
                  return yield* web.listen(name)
                }),
              notify: control.notify,
            })
            yield* Effect.scoped(
              Effect.gen(function* () {
                const stream = yield* service.subscribe(id, {
                  onReady: Effect.suspend(() => Queue.offer(confirmations, ++ready).pipe(Effect.asVoid)),
                })
                expect(yield* Queue.take(confirmations)).toBe(1)
                const rows = yield* control<{ pid: number }>`SELECT pid FROM pg_stat_activity
          WHERE application_name = ${id} AND datname = current_database() AND usename = current_user
          AND backend_type = 'client backend' AND pid <> pg_backend_pid()`
                expect(rows).toHaveLength(1)
                const result = yield* control<{ stopped: boolean }>`SELECT pg_terminate_backend(pid) AS stopped
          FROM pg_stat_activity WHERE pid = ${rows[0]!.pid} AND application_name = ${id}
          AND datname = current_database() AND usename = current_user AND pid <> pg_backend_pid()`
                expect(result[0]?.stopped).toBe(true)
                yield* Deferred.await(retrying)
                expect((yield* web.poolStats).used).toBe(0)
                expect(ready).toBe(1)
                if (action === 'cancel') return
                yield* Deferred.succeed(resume, undefined)
                expect(yield* Queue.take(confirmations)).toBe(2)
                expect((yield* web.poolStats).used).toBe(1)
                yield* control.notify(topic, envelope(id, '0'))
                expect(yield* Stream.runCollect(Stream.take(stream, 1))).toEqual(['0'])
              }),
            )
            expect((yield* web.poolStats).used).toBe(0)
            expect(attempts).toBe(2)
          }),
        ).pipe(Effect.timeout('12 seconds')),
      ),
    15000,
  )
}
it.skipIf(!url)(
  'shares one confirmed LISTEN, never echoes twice and releases both independent pools',
  async () => {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const pool = Effect.gen(function* () {
            const context = yield* Layer.build(PgClient.layer({ url: Redacted.make(url!) }))
            return Context.get(context, PgClient.PgClient)
          })
          const web = yield* pool
          const worker = yield* pool
          expect(web).not.toBe(worker)
          const receiver = yield* makeBroker(web)
          const sender = yield* makeBroker(worker)
          const channel = crypto.randomUUID()
          yield* Effect.scoped(
            Effect.gen(function* () {
              const ready = yield* Deferred.make<void>()
              const stream = yield* receiver.subscribe(channel, {
                onReady: Deferred.succeed(ready, undefined).pipe(Effect.asVoid),
              })
              yield* Deferred.await(ready)
              yield* worker.notify(topic, envelope(channel, 'invalid'))
              yield* sender.publish(channel, 1)
              expect(yield* Stream.runCollect(Stream.take(stream, 1))).toEqual(['1'])
              yield* driverContract(receiver, sender)
              expect((yield* web.poolStats).used).toBe(1)
              expect((yield* worker.poolStats).used).toBe(0)
            }),
          )
          expect((yield* web.poolStats).used).toBe(0)
        }),
      ).pipe(Effect.timeout('12 seconds')),
    )
  },
  15000,
)
