import { channel } from 'node:diagnostics_channel'
import { PgClient } from '@effect/sql-pg'
import { Realtime, sse } from '../index'
import { Context, Deferred, Effect, Layer, Queue, Redacted, Stream } from 'effect'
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

const url = process.env.CONDUIT_TEST_REALTIME_POSTGRES_URL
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
