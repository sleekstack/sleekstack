import { sqlite } from '@sleekstack/db'
import { memoryMailer, SentMail } from '@sleekstack/mail'
import { memoryRealtime, Realtime } from '@sleekstack/realtime'
import { Chunk, Effect, Fiber, Layer, Stream, TestClock, TestContext } from 'effect'
import { describe, expect, it } from 'vitest'
import { Notifications, notificationsChannel, notificationsLayer, notify } from '../index'

const run = <A,>(body: Effect.Effect<A, never, Notifications | SentMail | Realtime>) =>
  Effect.runPromise(
    Effect.provide(
      body,
      notificationsLayer.pipe(
        Layer.provideMerge(
          Layer.mergeAll(sqlite({ filename: ':memory:' }), memoryMailer({ from: 'app@x.io' }), memoryRealtime),
        ),
        Layer.merge(TestContext.TestContext),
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
        yield* Effect.yieldNow()
        yield* notify(1, followed)
        yield* notify(2, followed)
        yield* notify(1, followed)
        yield* Effect.flatMap(Notifications, (n) => n.markAllRead(1))
        return Chunk.toArray(yield* Fiber.join(fiber))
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
