import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eventsLayer } from '@sleekstack/events'
import { dispatch, jobsLayer, runPending } from '@sleekstack/jobs'
import { Mailer, MailError, makeMailer, SentMail } from '@sleekstack/mail'
import { Effect, Layer, Logger } from 'effect'
import { TestClock } from 'effect/testing'
import welcome from '../modules/identity/services/welcome.layer'
import userRepository from '../modules/identity/services/user-repository.layer'
import { DbLive } from '../modules/shared/services/db'
import { testAppOn, identity, recovery } from './support'
import { describe, expect, it, vi } from 'vitest'
import { run } from './support'
import { articles } from './articles-effects'
import { SendDigests } from '../modules/articles/services/digest'
import { accessors } from '@sleekstack/start'
import { Comments } from '../modules/comments/services/comments'
import { Notifications } from '@sleekstack/notifications'
import { requireViewer, ViewerLive } from '../modules/identity/services/identity'

const { add: addComment } = accessors(Comments)

const follow = identity.follow
const login = identity.login
const register = identity.register
const requestPasswordReset = recovery.requestPasswordReset
const resetPassword = recovery.resetPassword
const verifyEmail = recovery.verifyEmail

const currentUserId = Effect.map(requireViewer, (v) => v.id)

const user = (name: string) => register({ username: name, email: `${name}@x.io`, password: 'secret1' })

describe('mail', () => {
  it('a registration queues the welcome mail, which the worker sends', async () => {
    const sent = await run(function* () {
      yield* user('ann')
      const before = (yield* SentMail).length
      yield* runPending
      return [before, (yield* SentMail).map((m) => [m.to, m.subject, m.text.split('\n')[0]])]
    })
    expect(sent).toEqual([
      0,
      [
        [['ann@x.io'], 'Welcome to Conduit', 'Welcome to Conduit, ann'],
        [['ann@x.io'], 'Confirm your Conduit email', expect.any(String)],
      ],
    ])
  })

  it('retries welcome Mail only when due across Worker restarts', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'welcome-'))
    const file = join(dir, 'conduit.db')
    const sent: string[] = []
    let attempts = 0
    const mailer = makeMailer(
      (message) =>
        Effect.suspend(() => {
          if (message.subject !== 'Welcome to Conduit') return Effect.void
          expect(message.to).toEqual(['ada@x.io'])
          if (++attempts === 1) return Effect.fail(new MailError({ cause: 'offline' }))
          sent.push(message.text.split('\n')[0]!)
          return Effect.void
        }),
      { from: 'test@x.io' },
    )
    const worker = welcome.pipe(
      Layer.provideMerge(
        Layer.mergeAll(eventsLayer, jobsLayer({ worker: false }), Layer.succeed(Mailer, mailer), userRepository),
      ),
      Layer.provide(DbLive(file)),
    )
    try {
      await Effect.runPromise(user('ada').pipe(Effect.provide(testAppOn(file)), Effect.provide(TestClock.layer())))
      for (const [seconds, expected] of [
        [0, 1],
        [9, 1],
        [10, 2],
        [60, 2],
      ] as const) {
        await Effect.runPromise(
          TestClock.adjust(`${seconds} seconds`).pipe(
            Effect.andThen(runPending),
            Effect.provide(worker),
            Effect.provide(Layer.merge(TestClock.layer(), Logger.layer([]))),
          ),
        )
        expect(attempts).toBe(expected)
      }
      expect(sent).toEqual(['Welcome to Conduit, ada'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('the weekly digest mails each reader the new articles of the authors they follow', async () => {
    const digests = await run(function* () {
      const ann = yield* user('ann')
      const bob = yield* user('bob')
      yield* user('cid')
      yield* Effect.provide(follow('bob'), ViewerLive(ann.token))
      yield* Effect.provide(
        articles.create({ title: 'Hello', description: 'd', body: 'b', tagList: [] }),
        ViewerLive(bob.token),
      )
      yield* dispatch(new SendDigests())
      yield* runPending
      return (yield* SentMail).filter((m) => m.subject === 'Your week on Conduit').map((m) => [m.to, m.text])
    })
    expect(digests).toEqual([
      [['ann@x.io'], expect.stringContaining('Hello (http://localhost:5173/article/hello) by bob')],
    ])
  })
})

/** The token of the link in the last mail with `subject`. */
const linkToken = (subject: string) =>
  Effect.map(
    SentMail,
    (sent) =>
      /\/(?:reset-password|verify-email)\/([\w.-]+)/.exec(sent.filter((m) => m.subject === subject).at(-1)!.text)![1]!,
  )

describe('account recovery', () => {
  it('keeps the boot origin for reset Mail after the environment changes', async () => {
    vi.stubEnv('PUBLIC_CONDUIT_URL', 'https://changed.example')
    try {
      const mail = await run(function* () {
        yield* user('river')
        yield* requestPasswordReset('river@x.io')
        yield* runPending
        return (yield* SentMail).find((m) => m.subject === 'Reset your Conduit password')
      })
      expect(mail?.text).toContain('http://localhost:5173/reset-password/')
    } finally {
      vi.unstubAllEnvs()
    }
  })
  it('the confirm link mailed on registration confirms the email once', async () => {
    const outcomes = await run(function* () {
      yield* user('ann')
      yield* runPending
      const token = yield* linkToken('Confirm your Conduit email')
      return [yield* Effect.result(verifyEmail({ token })), yield* Effect.result(verifyEmail({ token }))].map(
        (e) => e._tag,
      )
    })
    expect(outcomes).toEqual(['Success', 'Failure'])
  })

  it('a reset link sets a new password once, ending every session; an unknown email mails nothing', async () => {
    const outcome = await run(function* () {
      const old = yield* user('ann')
      yield* runPending
      const before = (yield* SentMail).length
      yield* requestPasswordReset('nobody@x.io')
      yield* requestPasswordReset('ann@x.io')
      yield* runPending
      const mailed = (yield* SentMail).length - before
      const token = yield* linkToken('Reset your Conduit password')
      yield* resetPassword({ token, password: 'new-secret' })
      const again = yield* Effect.flip(resetPassword({ token, password: 'other' }))
      const signedIn = yield* login({ email: 'ann@x.io', password: 'new-secret' })
      const stale = yield* Effect.flip(Effect.provide(requireViewer, ViewerLive(old.token)))
      return [mailed, again.errors, signedIn.username, stale._tag]
    })
    expect(outcome).toEqual([1, { link: ['is invalid or has expired'] }, 'ann', 'Unauthorized'])
  })

  it('only one pending password reset can spend the same link', async () => {
    const outcomes = await run(function* () {
      yield* user('ann')
      yield* requestPasswordReset('ann@x.io')
      yield* runPending
      const token = yield* linkToken('Reset your Conduit password')
      return yield* Effect.forEach(
        ['new-secret', 'other-secret'],
        (password) => Effect.result(resetPassword({ token, password })),
        { concurrency: 'unbounded' },
      )
    })
    expect(outcomes.map((outcome) => outcome._tag).sort()).toEqual(['Failure', 'Success'])
  })
})

describe('notifications', () => {
  it('a follow and a comment notify the followed user and the article author, in the inbox and by mail', async () => {
    const result = await run(function* () {
      const ann = yield* user('ann')
      const bob = yield* user('bob')
      yield* Effect.provide(follow('bob'), ViewerLive(ann.token))
      yield* Effect.provide(
        articles.create({ title: 'Post', description: 'd', body: 'b', tagList: [] }),
        ViewerLive(bob.token),
      )
      yield* Effect.provide(addComment('post', { body: 'nice' }), ViewerLive(ann.token))
      yield* Effect.provide(addComment('post', { body: 'thanks' }), ViewerLive(bob.token))
      yield* runPending
      const inbox = yield* Notifications
      const bobId = yield* Effect.provide(currentUserId, ViewerLive(bob.token))
      const mails = (yield* SentMail).filter((m) => m.to[0] === 'bob@x.io').map((m) => m.subject)
      return [(yield* inbox.inbox(bobId)).map((n) => [n.kind, n.text, n.url]), yield* inbox.unread(bobId), mails]
    })
    expect(result).toEqual([
      [
        ['comment', 'ann commented on "Post"', '/article/post'],
        ['followed', 'ann followed you', '/profile/ann'],
      ],
      2,
      expect.arrayContaining(['ann followed you', 'ann commented on "Post"']),
    ])
  })
})
