import { queued, runPending } from '@sleekstack/jobs'
import { PruneTags } from '../modules/articles/services/prune-tags'
import { AuthSecret } from '@sleekstack/auth'
import { Effect } from 'effect'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import { actingAs, run } from './support'
import { articles } from './articles-effects'
import { addComment } from '../modules/comments/services/comments'
import { Db } from '../modules/shared/services/db'
import { follow } from '../modules/identity/services/identity'
import { userFactory } from '../modules/identity/services/factories'
import { articleFactory } from '../modules/articles/services/factories'
import { demoSeeders } from '../modules/articles/services/demo-seed'
import { seed } from '@sleekstack/db'

const anon = actingAs(undefined)

const user = (username: string) => userFactory.create({ username })
const draft = (title: string, tagList?: ReadonlyArray<string>) => ({ title, description: 'd', body: 'b', tagList })

/** Alice and Bob, signed in. */
const people = Effect.all({
  alice: Effect.map(user('alice'), (u) => actingAs(u.token)),
  bob: Effect.map(user('bob'), (u) => actingAs(u.token)),
})

describe('create, get and update', () => {
  it('creates with a slug from the title, a clean tagList and the author', async () => {
    const article = await run(
      Effect.flatMap(people, ({ alice }) => alice(articles.create(draft('  Héllo, World! ', [' b', 'a', 'b', ' '])))),
    )
    expect(article).toMatchObject({
      slug: 'hello-world',
      title: 'Héllo, World!',
      tagList: ['a', 'b'],
      favorited: false,
      favoritesCount: 0,
      author: { username: 'alice', following: false },
    })
  })

  it('suffixes a colliding slug, and a new title regenerates it', async () => {
    const slugs = await run(
      Effect.gen(function* () {
        const { alice } = yield* people
        const first = yield* alice(articles.create(draft('Same')))
        const second = yield* alice(articles.create(draft('same!')))
        const third = yield* alice(articles.create(draft('Same')))
        const retitled = yield* alice(articles.update(second.slug, { title: 'Other' }))
        const kept = yield* alice(articles.update(third.slug, { title: 'Same' }))
        return [
          first.slug,
          second.slug,
          third.slug,
          retitled.slug,
          kept.slug,
          (yield* anon(articles.get('other'))).slug,
        ]
      }),
    )
    expect(slugs).toEqual(['same', 'same-2', 'same-3', 'other', 'same-3', 'other'])
  })

  it('updates only the given fields and stamps updatedAt', async () => {
    const [before, after] = await run(
      Effect.gen(function* () {
        const { alice } = yield* people
        const before = yield* alice(articles.create(draft('T', ['x'])))
        yield* TestClock.adjust(1000)
        return [before, yield* alice(articles.update('t', { body: 'new' }))] as const
      }),
    )
    expect(after).toEqual({ ...before, body: 'new', updatedAt: new Date(1000).toISOString() })
  })

  it.each([
    [
      'blank fields on create',
      (op: Ops) => op.alice(articles.create({ title: ' ', description: '', body: '' })),
      {
        _tag: 'ValidationError',
        errors: { title: ["can't be blank"], description: ["can't be blank"], body: ["can't be blank"] },
      },
    ],
    [
      'a blank title on update',
      (op: Ops) => op.alice(articles.update('t', { title: '' })),
      { _tag: 'ValidationError', errors: { title: ["can't be blank"] } },
    ],
    ['an update by a non-author', (op: Ops) => op.bob(articles.update('t', { body: 'x' })), { _tag: 'Forbidden' }],
    ['a delete by a non-author', (op: Ops) => op.bob(articles.delete('t')), { _tag: 'Forbidden' }],
    ['an anonymous create', () => anon(articles.create(draft('x'))), { _tag: 'Unauthorized' }],
    ['getting an unknown slug', () => anon(articles.get('nope')), { _tag: 'NotFound', resource: 'article' }],
    ['updating an unknown slug', (op: Ops) => op.alice(articles.update('nope', { body: 'x' })), { _tag: 'NotFound' }],
    ['deleting an unknown slug', (op: Ops) => op.alice(articles.delete('nope')), { _tag: 'NotFound' }],
    ['favoriting an unknown slug', (op: Ops) => op.alice(articles.favorite('nope')), { _tag: 'NotFound' }],
  ])('rejects %s', async (_, op, expected) => {
    const error = await run(
      Effect.gen(function* () {
        const ops = yield* people
        yield* ops.alice(articles.create(draft('T')))
        return yield* Effect.flip(op(ops) as Effect.Effect<unknown, unknown, Db | AuthSecret>)
      }),
    )
    expect(error).toMatchObject(expected)
  })
})

type Ops = Effect.Success<typeof people>

describe('list and feed', () => {
  /**
   * Alice writes a (tag x) then c (tags x, y); Bob writes b (tag x) between them; Bob favorites c. A day apart, from
   * 1970-01-01 (the test clock's start).
   */
  const seeded = Effect.gen(function* () {
    const ops = yield* people
    yield* ops.alice(articles.create(draft('a', ['x'])))
    yield* TestClock.adjust('1 day')
    yield* ops.bob(articles.create(draft('b', ['x'])))
    yield* TestClock.adjust('1 day')
    yield* ops.alice(articles.create(draft('c', ['x', 'y'])))
    yield* ops.bob(articles.favorite('c'))
    return ops
  })
  const slugsOf = (list: { articles: ReadonlyArray<{ slug: string }>; articlesCount: number }) => [
    list.articles.map((a) => a.slug),
    list.articlesCount,
  ]

  it.each([
    ['everything, newest first', {}, [['c', 'b', 'a'], 3]],
    ['by tag', { tag: 'y' }, [['c'], 1]],
    ['by author', { author: 'bob' }, [['b'], 1]],
    ['tag, author and favorited combined', { tag: 'x', author: 'alice', favorited: 'bob' }, [['c'], 1]],
    ['an unknown author', { author: 'nobody' }, [[], 0]],
    ['offset past the count', { offset: '10' }, [[], 3]],
    ['an offset beyond SQLite integers', { offset: '1e20' }, [[], 3]],
    ['limit 0, clamped to 1', { limit: 0 }, [['c'], 3]],
    ['a huge limit, clamped to 100', { limit: '100000' }, [['c', 'b', 'a'], 3]],
    ['a negative offset, clamped to 0', { limit: 1, offset: -5 }, [['c'], 3]],
    ['limit and offset paging', { limit: '1', offset: '1' }, [['b'], 3]],
    ['published since a day', { since: '1970-01-02' }, [['c', 'b'], 2]],
    ['published until a day, that day included', { until: '1970-01-02' }, [['b', 'a'], 2]],
    ['published on one day', { since: '1970-01-02', until: '1970-01-02' }, [['b'], 1]],
  ])('lists %s', async (_, query, expected) => {
    expect(slugsOf(await run(Effect.andThen(seeded, anon(articles.list(query)))))).toEqual(expected)
  })

  it('orders articles created at the same instant by id, newest first', async () => {
    const list = await run(
      Effect.gen(function* () {
        const { alice } = yield* people
        for (const t of ['one', 'two', 'three']) yield* alice(articles.create(draft(t)))
        return yield* anon(articles.list({}))
      }),
    )
    expect(slugsOf(list)).toEqual([['three', 'two', 'one'], 3])
  })

  it.each([
    ['limit', { limit: 'ten' }],
    ['offset', { offset: 'x' }],
  ])('rejects a non-numeric %s', async (field, query) => {
    const error = await run(Effect.flip(anon(articles.list(query))))
    expect(error).toMatchObject({ _tag: 'ValidationError', errors: { [field]: ['must be a number'] } })
  })

  it('feeds the authors the viewer follows, and needs a viewer', async () => {
    const [list, error] = await run(
      Effect.gen(function* () {
        const { bob } = yield* seeded
        yield* bob(follow('alice'))
        return [yield* bob(articles.feed({})), yield* Effect.flip(anon(articles.feed({})))] as const
      }),
    )
    expect(slugsOf(list)).toEqual([['c', 'a'], 2])
    expect(list.articles[0]!.author.following).toBe(true)
    expect(error._tag).toBe('Unauthorized')
  })

  it('lists the tags in use, sorted', async () => {
    expect(await run(Effect.andThen(seeded, articles.tags()))).toEqual(['x', 'y'])
  })

  it('a queued prune removes the tags no article uses and keeps the rest', async () => {
    const left = await run(
      Effect.gen(function* () {
        const { alice } = yield* people
        yield* alice(articles.create(draft('A', ['x', 'y'])))
        yield* alice(articles.create(draft('B', ['y'])))
        yield* alice(articles.delete('a'))
        const sql = yield* Db
        const tags = sql<{ name: string }>`SELECT name FROM tags ORDER BY name`.pipe(
          Effect.map((rows) => rows.map((r) => r.name)),
          Effect.orDie,
        )
        const before = yield* tags
        const prunes = (yield* queued(PruneTags)).length
        yield* runPending
        return [before, prunes, yield* tags]
      }),
    )
    expect(left).toEqual([['x', 'y'], 1, ['y']])
  })

  it('the cached tags list is dropped when an article is written', async () => {
    const seen = await run(
      Effect.gen(function* () {
        const { alice } = yield* people
        const seen = [yield* articles.tags()]
        yield* alice(articles.create(draft('T', ['x'])))
        seen.push(yield* articles.tags())
        yield* alice(articles.update('t', { tagList: ['y'] }))
        seen.push(yield* articles.tags())
        yield* alice(articles.delete('t'))
        return [...seen, yield* articles.tags()]
      }),
    )
    expect(seen).toEqual([[], ['x'], ['y'], []])
  })

  it('round-trips any tag text through the article, the tags list and the tag filter', async () => {
    const odd = 'a\u001fb,"c"'
    const [article, all, filtered] = await run(
      Effect.gen(function* () {
        const { alice } = yield* people
        const article = yield* alice(articles.create(draft('T', [odd, 'a'])))
        return [article, yield* articles.tags(), yield* anon(articles.list({ tag: odd }))] as const
      }),
    )
    expect(article.tagList).toEqual(['a', odd])
    expect(all).toEqual(['a', odd])
    expect(filtered.articlesCount).toBe(1)
  })
})

describe('favorites and viewer-relative flags', () => {
  it('favorites idempotently with a COUNT-derived count, relative to the viewer', async () => {
    const seen = await run(
      Effect.gen(function* () {
        const { alice, bob } = yield* people
        yield* alice(articles.create(draft('T')))
        const flags = (a: { favorited: boolean; favoritesCount: number; author: { following: boolean } }) => [
          a.favorited,
          a.favoritesCount,
          a.author.following,
        ]
        yield* bob(follow('alice'))
        return [
          flags(yield* bob(articles.favorite('t'))),
          flags(yield* bob(articles.favorite('t'))),
          flags(yield* alice(articles.favorite('t'))),
          flags(yield* anon(articles.get('t'))),
          flags(yield* alice(articles.get('t'))),
          flags(yield* bob(articles.unfavorite('t'))),
          flags(yield* bob(articles.unfavorite('t'))),
        ]
      }),
    )
    expect(seen).toEqual([
      [true, 1, true],
      [true, 1, true],
      [true, 2, false],
      [false, 2, false],
      [true, 2, false],
      [false, 1, true],
      [false, 1, true],
    ])
  })
})

describe('deleteArticle', () => {
  it('cascades to tag links, favorites and comments', async () => {
    const left = await run(
      Effect.gen(function* () {
        const { alice, bob } = yield* people
        yield* alice(articles.create(draft('T', ['x'])))
        yield* bob(articles.favorite('t'))
        yield* bob(addComment('t', { body: 'hi' }))
        yield* alice(articles.delete('t'))
        const sql = yield* Db
        const count = (table: string) =>
          Effect.map(sql<{ n: number }>`SELECT COUNT(*) AS n FROM ${sql(table)}`.pipe(Effect.orDie), ([r]) => r!.n)
        return {
          articles: yield* count('articles'),
          links: yield* count('article_tags'),
          favorites: yield* count('favorites'),
          comments: yield* count('comments'),
          tags: yield* articles.tags(),
          get: (yield* Effect.flip(anon(articles.get('t'))))._tag,
        }
      }),
    )
    expect(left).toEqual({ articles: 0, links: 0, favorites: 0, comments: 0, tags: [], get: 'NotFound' })
  })
})

describe('factories and the demo seed', () => {
  it('a factory publishes numbered articles as the viewer', async () => {
    const list = await run(
      Effect.gen(function* () {
        const { alice } = yield* people
        yield* alice(articleFactory.createMany(2, { tagList: ['x'] }))
        return yield* anon(articles.list({}))
      }),
    )
    expect(list.articles.map((a) => [a.title, a.tagList, a.author.username])).toEqual([
      [expect.stringMatching(/^Article \d+$/), ['x'], 'alice'],
      [expect.stringMatching(/^Article \d+$/), ['x'], 'alice'],
    ])
  })

  it('the demo seed writes three writers who follow each other, with two articles each, once', async () => {
    const result = await run(
      Effect.gen(function* () {
        const first = yield* seed(demoSeeders)
        const again = yield* seed(demoSeeders)
        const list = yield* anon(articles.list({ limit: 20 }))
        const sql = yield* Db
        const [follows] = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM follows`
        return [first, again, list.articlesCount, new Set(list.articles.map((a) => a.author.username)), follows!.n]
      }),
    )
    expect(result).toEqual([['0001_demo'], [], 6, new Set(['ada', 'grace', 'linus']), 6])
  })
})
