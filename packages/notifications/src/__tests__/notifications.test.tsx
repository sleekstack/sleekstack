import { sqlite } from '@sleekstack/db'
import { memoryMailer, SentMail } from '@sleekstack/mail'
import { memoryRealtime, Realtime } from '@sleekstack/realtime'
import { Effect, Fiber, Layer, Stream } from 'effect'
import { ConnectionError, SqlError } from 'effect/sql/SqlError'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import { makeBroker } from '../../../realtime/dist/broker.js'
import { Notifications, notificationsChannel, notificationsLayer, notify } from '../index'

const run = <A,>(body: Effect.Effect<A, never, Notifications | SentMail | Realtime>, realtime = memoryRealtime) =>
  Effect.runPromise(
    Effect.provide(
      body,
      notificationsLayer.pipe(
        Layer.provideMerge(
          Layer.mergeAll(sqlite({ filename: ':memory:' }), memoryMailer({ from: 'app@x.io' }), realtime),
        ),
        Layer.merge(TestClock.layer()),
        Layer.orDie,
      ),
    ),
  )

const followed = { kind: 'followed', text: 'bob followed you', url: '/profile/bob' }

describe('notifications', () => {
  it("publishes the recipient's unread count on their channel whenever it changes", async () => {
    const counts = await run(
      Effect.gen(function* () {
        const realtime = yield* Realtime
        const fiber = yield* Effect.forkChild(
          Effect.scoped(
            Effect.flatMap(realtime.subscribe(notificationsChannel(1)), (s) => Stream.runCollect(Stream.take(s, 3))),
          ),
        )
        yield* Effect.yieldNow
        yield* notify(1, followed)
        yield* notify(2, followed)
        yield* notify(1, followed)
        yield* Effect.flatMap(Notifications, (n) => n.markAllRead(1))
        return yield* Fiber.join(fiber)
      }),
    )
    expect(counts).toEqual(['1', '2', '0'])
  })

  it("notify puts it in the recipient's inbox, newest first, unread until marked read", async () => {
    const result = await run(
      Effect.gen(function* () {
        const n = yield* Notifications
        yield* notify(1, followed)
        yield* TestClock.adjust('1 minute')
        yield* notify(1, { kind: 'comment', text: 'cid commented', url: null })
        yield* notify(2, followed)
        const before = [yield* n.unread(1), (yield* n.inbox(1)).map((x) => [x.kind, x.read, x.createdAt])]
        yield* n.markAllRead(1)
        return [...before, yield* n.unread(1), yield* n.unread(2)]
      }),
    )
    expect(result).toEqual([
      2,
      [
        ['comment', false, '1970-01-01T00:01:00.000Z'],
        ['followed', false, '1970-01-01T00:00:00.000Z'],
      ],
      0,
      1,
    ])
  })

  it('publishes the full unread count even when the inbox shows only the newest 20', async () => {
    await run(
      Effect.scoped(
        Effect.gen(function* () {
          const service = yield* Notifications
          for (let i = 0; i < 20; i++) yield* notify(1, followed)
          const messages = yield* (yield* Realtime).subscribe('notifications:1')
          yield* notify(2, followed)
          yield* notify(1, { ...followed, text: 'latest' })
          const inbox = yield* service.inbox(1)
          expect(inbox).toHaveLength(20)
          expect(inbox[0]).toMatchObject({ ...followed, text: 'latest', read: false })
          expect(yield* service.unread(1)).toBe(21)
          yield* service.markAllRead(1)
          expect(yield* service.unread(1)).toBe(0)
          expect(yield* service.unread(2)).toBe(1)
          expect(yield* Stream.runCollect(Stream.take(messages, 2))).toEqual(['21', '0'])
        }),
      ),
    )
  })

  it('keeps one inbox item and one Mail when both unread publications fail', async () => {
    const attempts: string[] = []
    const offline = Layer.effect(
      Realtime,
      makeBroker({
        listen: () => Effect.die('unexpected listener'),
        notify: (_, payload) =>
          Effect.suspend(() => {
            attempts.push(JSON.parse(payload).json)
            return Effect.fail(new SqlError({ reason: new ConnectionError({ cause: 'offline' }) }))
          }),
      }),
    )
    await run(
      Effect.gen(function* () {
        const n = yield* Notifications
        yield* notify(1, followed, { mail: { to: 'ann@x.io', subject: 'New follower', body: <p>bob followed you</p> } })
        const inbox = yield* n.inbox(1)
        expect(inbox).toEqual([expect.objectContaining({ ...followed, read: false })])
        expect(yield* n.unread(1)).toBe(1)
        yield* n.markAllRead(1)
        expect(yield* n.inbox(1)).toEqual([{ ...inbox[0], read: true }])
        expect(yield* n.unread(1)).toBe(0)
        expect((yield* SentMail).map((m) => m.to)).toEqual([['ann@x.io']])
        expect(attempts).toEqual(['1', '0'])
      }),
      offline,
    )
  })

  it('a notification with a mail sends it too', async () => {
    const sent = await run(
      Effect.andThen(
        notify(1, followed, { mail: { to: 'ann@x.io', subject: 'New follower', body: <p>bob followed you</p> } }),
        SentMail,
      ),
    )
    expect(sent.map((m) => [m.to, m.subject, m.text])).toEqual([[['ann@x.io'], 'New follower', 'bob followed you']])
  })
})
