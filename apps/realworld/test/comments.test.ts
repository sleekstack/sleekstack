import { AuthSecret } from '@sleekstack/auth'
import { Effect } from 'effect'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import { actingAs, run } from './support'
import { articles } from './articles-effects'
import { addComment, deleteComment, listComments } from '../modules/comments/services/comments'
import { deleteCommentRow } from '../modules/comments/services/comment-queries'
import { Db } from '../modules/shared/services/db'
import { follow, register } from '../modules/identity/services/identity'

const anon = actingAs(undefined)

const user = (name: string) =>
  Effect.map(register({ username: name, email: `${name}@x.io`, password: 'secret' }), (u) => actingAs(u.token))

/** Alice's article `t` and a first comment on it by Bob. */
const seeded = Effect.gen(function* () {
  const alice = yield* user('alice')
  const bob = yield* user('bob')
  yield* alice(articles.create({ title: 'T', description: 'd', body: 'b' }))
  const first = yield* bob(addComment('t', { body: 'first' }))
  return { alice, bob, first }
})

describe('comments', () => {
  it('lists newest first, with following relative to the viewer', async () => {
    const [asAlice, asAnon] = await run(
      Effect.gen(function* () {
        const { alice } = yield* seeded
        yield* TestClock.adjust(1000)
        yield* alice(addComment('t', { body: 'second' }))
        yield* alice(follow('bob'))
        return [yield* alice(listComments('t')), yield* anon(listComments('t'))] as const
      }),
    )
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
    await run(
      Effect.gen(function* () {
        const { alice, bob, first } = yield* seeded
        yield* alice(articles.create({ title: 'Other', description: 'd', body: 'b' }))
        const input = { body: "It's mine", id: first.id, article_id: 999, author_id: 999 }
        const second = yield* bob(addComment('t', input))
        expect(second.author.username).toBe('bob')
        expect(second.body).toBe(input.body)
        expect(yield* Effect.flip(bob(deleteComment('other', first.id)))).toMatchObject({
          _tag: 'NotFound',
          resource: 'comment',
        })
        const rows = yield* anon(listComments('t'))
        expect(rows.map((c) => c.id)).toEqual([second.id, first.id])
        expect(yield* anon(listComments('other'))).toEqual([])
      }),
    )
  })

  it('does not delete a reused comment id if the article or author has changed since authorization', async () => {
    await run(
      Effect.gen(function* () {
        const { first } = yield* seeded
        const db = yield* Db
        const [row] = yield* db<{ article_id: number; author_id: number }>`
          SELECT article_id, author_id FROM comments WHERE id = ${first.id}`
        const { article_id, author_id } = row!
        yield* deleteCommentRow(db, { id: first.id, article_id: article_id + 1, author_id })
        yield* deleteCommentRow(db, { id: first.id, article_id, author_id: author_id + 1 })
        expect(yield* anon(listComments('t'))).toEqual([first])
      }),
    )
  })

  it('lets the author delete their comment', async () => {
    const left = await run(
      Effect.gen(function* () {
        const { bob, first } = yield* seeded
        yield* bob(deleteComment('t', first.id))
        return yield* anon(listComments('t'))
      }),
    )
    expect(left).toEqual([])
  })

  it.each([
    [
      'a blank body',
      (s: Seeded) => s.bob(addComment('t', { body: '  ' })),
      { _tag: 'ValidationError', errors: { body: ["can't be blank"] } },
    ],
    ['an anonymous comment', () => anon(addComment('t', { body: 'x' })), { _tag: 'Unauthorized' }],
    [
      'a comment on an unknown slug',
      (s: Seeded) => s.bob(addComment('nope', { body: 'x' })),
      { _tag: 'NotFound', resource: 'article' },
    ],
    ['listing an unknown slug', () => anon(listComments('nope')), { _tag: 'NotFound', resource: 'article' }],
    // The article's author is not the comment's author.
    ['a delete by a non-author', (s: Seeded) => s.alice(deleteComment('t', s.first.id)), { _tag: 'Forbidden' }],
    [
      'deleting an unknown comment',
      (s: Seeded) => s.bob(deleteComment('t', 999)),
      { _tag: 'NotFound', resource: 'comment' },
    ],
  ])('rejects %s', async (_, op, expected) => {
    const error = await run(
      Effect.flatMap(seeded, (s) => Effect.flip(op(s) as Effect.Effect<unknown, unknown, Db | AuthSecret>)),
    )
    expect(error).toMatchObject(expected)
  })
})

type Seeded = Effect.Success<typeof seeded>
