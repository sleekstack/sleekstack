import { dispatch, runPending } from '@sleekstack/jobs'
import { SentMail } from '@sleekstack/mail'
import { Effect } from 'effect'
import { describe, expect, it } from 'vitest'
import { run } from './support'
import { articles } from './articles-effects'
import { SendDigests } from '../modules/articles/services/digest'
import { addComment } from '../modules/comments/services/comments'
import { Notifications } from '@sleekstack/notifications'
import { requestPasswordReset, resetPassword, verifyEmail } from '../modules/identity/services/recovery'
import { follow, login, register, requireViewer, ViewerLive } from '../modules/identity/services/identity'

const currentUserId = Effect.map(requireViewer, (v) => v.id)

const user = (name: string) => register({ username: name, email: `${name}@x.io`, password: 'secret1' })

describe('mail', () => {
  it('a registration queues the welcome mail, which the worker sends', async () => {
    const sent = await run(
      Effect.gen(function* () {
        yield* user('ann')
        const before = (yield* SentMail).length
        yield* runPending
        return [before, (yield* SentMail).map((m) => [m.to, m.subject, m.text.split('\n')[0]])]
      }),
    )
    expect(sent).toEqual([
      0,
      [
        [['ann@x.io'], 'Welcome to Conduit', 'Welcome to Conduit, ann'],
        [['ann@x.io'], 'Confirm your Conduit email', expect.any(String)],
      ],
    ])
  })

  it('the weekly digest mails each reader the new articles of the authors they follow', async () => {
    const digests = await run(
      Effect.gen(function* () {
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
      }),
    )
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
  it('the confirm link mailed on registration confirms the email once', async () => {
    const outcomes = await run(
      Effect.gen(function* () {
        yield* user('ann')
        yield* runPending
        const token = yield* linkToken('Confirm your Conduit email')
        return [yield* Effect.result(verifyEmail({ token })), yield* Effect.result(verifyEmail({ token }))].map(
          (e) => e._tag,
        )
      }),
    )
    expect(outcomes).toEqual(['Success', 'Failure'])
  })

  it('a reset link sets a new password once, ending every session; an unknown email mails nothing', async () => {
    const outcome = await run(
      Effect.gen(function* () {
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
      }),
    )
    expect(outcome).toEqual([1, { link: ['is invalid or has expired'] }, 'ann', 'Unauthorized'])
  })

  it('only one pending password reset can spend the same link', async () => {
    const outcomes = await run(
      Effect.gen(function* () {
        yield* user('ann')
        yield* requestPasswordReset('ann@x.io')
        yield* runPending
        const token = yield* linkToken('Reset your Conduit password')
        return yield* Effect.forEach(
          ['new-secret', 'other-secret'],
          (password) => Effect.result(resetPassword({ token, password })),
          { concurrency: 'unbounded' },
        )
      }),
    )
    expect(outcomes.map((outcome) => outcome._tag).sort()).toEqual(['Failure', 'Success'])
  })
})

describe('notifications', () => {
  it('a follow and a comment notify the followed user and the article author, in the inbox and by mail', async () => {
    const result = await run(
      Effect.gen(function* () {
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
      }),
    )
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
