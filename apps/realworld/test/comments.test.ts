import { AuthSecret } from '@sleekstack/auth'
import { dispatch, runPending } from '@sleekstack/jobs'
import { SentMail } from '@sleekstack/mail'
import { Effect } from 'effect'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import { actingAs, run, identity } from './support'
import { articles } from './articles-effects'
import { Comments } from '../modules/comments/services/comments'
import { CommentRepository } from '../modules/comments/services/comment-repository'
import { NotifyComment } from '../modules/comments/services/notify-comment'
import { Db } from '../modules/shared/services/db'

const { list, create, destroy } = Comments.actions()
const params = { slug: 't' }

const follow = identity.follow
const register = identity.register

const anon = actingAs(undefined)

const user = (name: string) =>
  Effect.map(register({ username: name, email: `${name}@x.io`, password: 'secret' }), (u) => actingAs(u.token))

/** Alice's article `t` and a first comment on it by Bob. */
function* seeded() {
  const alice = yield* user('alice')
  const bob = yield* user('bob')
  yield* alice(articles.create({ title: 'T', description: 'd', body: 'b' }))
  const first = yield* bob(create({ params, body: { body: 'first' } }))
  return { alice, bob, first }
}

describe('comments', () => {
  it('limits each reader to 30 comments a minute, by the declared rate limit', async () => {
    const results = await run(function* () {
      const { alice, bob } = yield* seeded()
      for (let i = 1; i < 30; i++) yield* bob(create({ params, body: { body: `more ${i}` } }))
      const refused = yield* Effect.flip(bob(create({ params, body: { body: 'one too many' } })))
      // Another reader has a window of their own, and the window ends.
      yield* alice(create({ params, body: { body: 'mine' } }))
      yield* TestClock.adjust('1 minute')
      yield* bob(create({ params, body: { body: 'later' } }))
      return refused
    })
    expect(results).toMatchObject({ _tag: 'TooManyRequests' })
  })

  it('lists newest first, with following relative to the viewer', async () => {
    const [asAlice, asAnon] = await run(function* () {
      const { alice } = yield* seeded()
      yield* TestClock.adjust(1000)
      yield* alice(create({ params, body: { body: 'second' } }))
      yield* alice(follow('bob'))
      return [yield* alice(list({ params })), yield* anon(list({ params }))] as const
    })
    const view = (list: typeof asAlice) => list.map((c) => [c.body, c.author.username, c.author.following])
    expect(view(asAlice)).toEqual([
      ['second', 'alice', false],
      ['first', 'bob', true],
    ])
    expect(view(asAnon)).toEqual([
      ['second', 'alice', false],
      ['first', 'bob', false],
    ])
  })

  it('scopes deletes to the article and orders comments with equal timestamps by id', async () => {
    await run(function* () {
      const { alice, bob, first } = yield* seeded()
      yield* alice(articles.create({ title: 'Other', description: 'd', body: 'b' }))
      const input = { body: "It's mine", id: first.id, articleId: 999, authorId: 999 }
      const second = yield* bob(create({ params, body: input }))
      expect(second.author.username).toBe('bob')
      expect(second.body).toBe(input.body)
      expect(yield* Effect.flip(bob(destroy({ params: { slug: 'other', id: first.id } })))).toMatchObject({
        _tag: 'NotFound',
        resource: 'comment',
      })
      const rows = yield* anon(list({ params }))
      expect(rows.map((c) => c.id)).toEqual([second.id, first.id])
      expect(yield* anon(list({ params: { slug: 'other' } }))).toEqual([])
    })
  })

  it('does not delete a reused comment id if the article or author has changed since authorization', async () => {
    await run(function* () {
      const { first } = yield* seeded()
      const repository = yield* CommentRepository
      const { articleId, authorId } = (yield* repository.get({ id: first.id }))!
      yield* repository.delete({ id: first.id, articleId: articleId + 1, authorId })
      yield* repository.delete({ id: first.id, articleId, authorId: authorId + 1 })
      expect(yield* anon(list({ params }))).toEqual([first])
    })
  })

  it("lets a moderator delete anyone's comment, and no other reader", async () => {
    const [refused, left] = await run(function* () {
      const { alice, first } = yield* seeded()
      const carol = yield* user('carol')
      const mod = yield* user('mod')
      const db = yield* Db
      yield* db`UPDATE users SET roles = ${'["moderator"]'} WHERE username = 'mod'`
      const refused = yield* Effect.flip(carol(destroy({ params: { ...params, id: first.id } })))
      yield* Effect.flip(alice(destroy({ params: { ...params, id: first.id } })))
      yield* mod(destroy({ params: { ...params, id: first.id } }))
      return [refused, yield* anon(list({ params }))] as const
    })
    expect(refused).toMatchObject({ _tag: 'Forbidden' })
    expect(left).toEqual([])
  })

  it('lets the author delete their comment', async () => {
    const left = await run(function* () {
      const { bob, first } = yield* seeded()
      yield* bob(destroy({ params: { ...params, id: first.id } }))
      return yield* anon(list({ params }))
    })
    expect(left).toEqual([])
  })

  it.each(['', ' \t\n'])('rejects a blank comment (%j) without changing the article comments', async (body) => {
    await run(function* () {
      const { bob, first } = yield* seeded()
      expect(yield* Effect.flip(bob(create({ params, body: { body } })))).toMatchObject({
        _tag: 'ValidationError',
        errors: { body: ["can't be blank"] },
        reasons: { body: 'blank' },
      })
      expect(yield* anon(list({ params }))).toEqual([first])
    })
  })

  it.each([
    ['an anonymous comment', () => anon(create({ params, body: { body: 'x' } })), { _tag: 'Unauthorized' }],
    [
      'an anonymous comment before body validation',
      () => anon(create({ params, body: { body: '' } })),
      { _tag: 'Unauthorized' },
    ],
    [
      'an anonymous delete before article lookup',
      () => anon(destroy({ params: { slug: 'nope', id: 999 } })),
      { _tag: 'Unauthorized' },
    ],
    [
      'a comment on an unknown slug',
      (s: Seeded) => s.bob(create({ params: { slug: 'nope' }, body: { body: 'x' } })),
      { _tag: 'NotFound', resource: 'article' },
    ],
    [
      'listing an unknown slug',
      () => anon(list({ params: { slug: 'nope' } })),
      { _tag: 'NotFound', resource: 'article' },
    ],
    // The article's author is not the comment's author.
    [
      'a delete by a non-author',
      (s: Seeded) => s.alice(destroy({ params: { ...params, id: s.first.id } })),
      { _tag: 'Forbidden', errors: { comment: ['is not yours'] } },
    ],
    [
      'deleting an unknown comment',
      (s: Seeded) => s.bob(destroy({ params: { ...params, id: 999 } })),
      { _tag: 'NotFound', resource: 'comment' },
    ],
  ])('rejects %s', async (_, op, expected) => {
    const error = await run(function* () {
      return yield* Effect.flip(op(yield* seeded()) as Effect.Effect<unknown, unknown, Db | AuthSecret>)
    })
    expect(error).toMatchObject(expected)
  })
})

describe("the author's comment notification", () => {
  const jobs = Effect.flatMap(
    Db,
    (db) => db<{ payload: string }>`SELECT payload FROM sleek_jobs WHERE tag = 'NotifyComment'`,
  )
  const inbox = Effect.flatMap(Db, (db) => db<{ text: string }>`SELECT text FROM sleek_notifications ORDER BY id`)

  it('is queued with the comment, before the reader sees success', async () => {
    const queued = await run(function* () {
      const { first } = yield* seeded()
      return { first, payloads: (yield* jobs).map((row) => JSON.parse(row.payload)) }
    })
    expect(queued.payloads).toEqual([expect.objectContaining({ commentId: queued.first.id })])
  })

  it('cannot be lost to a refused queue: then the comment is not saved either', async () => {
    const result = await run(function* () {
      const alice = yield* user('alice')
      const bob = yield* user('bob')
      yield* alice(articles.create({ title: 'T', description: 'd', body: 'b' }))
      yield* (yield* Db)`DROP TABLE sleek_jobs`
      const exit = yield* Effect.exit(bob(create({ params, body: { body: 'lost?' } })))
      return { failed: exit._tag === 'Failure', comments: yield* anon(list({ params })) }
    })
    expect(result).toEqual({ failed: true, comments: [] })
  })

  it('delivers once when a Job is retried, and once per comment', async () => {
    const result = await run(function* () {
      const { bob, first } = yield* seeded()
      yield* runPending
      // The same Job again, as after a crash between delivery and the queue's record of it.
      yield* dispatch(new NotifyComment({ commentId: first.id }))
      yield* runPending
      // Another comment with the same words is another event.
      yield* bob(create({ params, body: { body: 'first' } }))
      yield* runPending
      return { inbox: yield* inbox, mails: (yield* SentMail).filter((m) => m.subject.includes('commented')).length }
    })
    expect(result.inbox.map((row) => row.text)).toEqual(['bob commented on "T"', 'bob commented on "T"'])
    expect(result.mails).toBe(2)
  })

  it('fails visibly once its attempts run out, delivering nothing', async () => {
    const result = await run(function* () {
      yield* seeded()
      const db = yield* Db
      yield* db`DROP TABLE sleek_notifications`
      for (const wait of [0, 10_000, 20_000]) {
        yield* TestClock.adjust(wait)
        yield* runPending
      }
      return {
        waiting: (yield* jobs).length,
        failed: yield* db<{ tag: string }>`SELECT tag FROM sleek_failed_jobs`,
      }
    })
    expect(result).toEqual({ waiting: 0, failed: [{ tag: 'NotifyComment' }] })
  })
})

type Seeded = ReturnType<typeof seeded> extends Generator<any, infer A> ? A : never
