import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import nightly from '../modules/articles/services/prune-tags-nightly.layer'
import prune from '../modules/articles/services/prune-tags.layer'
import articleRepository from '../modules/articles/services/article-repository.layer'
import { jobsLayer, queued, runPending } from '@sleekstack/jobs'
import { PruneTags } from '../modules/articles/services/prune-tags'
import { AuthSecret } from '@sleekstack/auth'
import { Effect, Layer, ManagedRuntime, Schema } from 'effect'
import { Article, ReadingRequest, ReadingSnapshot, ViewIncrement } from '../modules/articles'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import { actingAs, run, testAppOn, drafts, identity } from './support'
import { articles } from './articles-effects'
import { add as addComment } from '../server/comments-api.rpc'
import { Db, DbLive } from '../modules/shared/services/db'
import { userFactory } from '../modules/identity/services/factories'
import { articleFactory } from '../modules/articles/services/factories'
import { demoSeeders } from '../modules/articles/services/demo-seed'
import { seed } from '@sleekstack/db'
import { Storage } from '@sleekstack/storage'

const follow = identity.follow
const savedDraft = drafts.saved
const saveDraft = drafts.save

it.each(['interrupt', 'put', 'database'])('compensates a cover stage on %s failure', async (fault) => {
  await run(function* () {
    const { alice } = yield* people
    const storage = yield* Storage
    const sql = yield* Db
    const initial = yield* alice(savedDraft(''))
    if (fault === 'database')
      yield* sql`CREATE TRIGGER broken BEFORE INSERT ON drafts BEGIN SELECT RAISE(ABORT, 'failed'); END`
    let staged = ''
    const result = yield* Effect.exit(
      alice(
        saveDraft(initial, undefined, {
          name: 'a.png',
          extension: 'png',
          type: 'image/png',
          data: new Uint8Array([137, 80, 78, 71]),
        }),
      ).pipe(
        Effect.provideService(Storage, {
          ...storage,
          put: (key, data) => {
            staged = key
            return Effect.andThen(
              storage.put(key, data),
              fault === 'database' ? Effect.void : fault === 'interrupt' ? Effect.interrupt : Effect.die('disk'),
            )
          },
        }),
      ),
    )
    expect(result._tag).toBe('Failure')
    expect(staged).toMatch(/^article-images\//)
    expect((yield* storage.get(staged))._tag).toBe('None')
    expect(yield* alice(savedDraft(''))).toEqual(initial)
  })
})

it('decodes an opening separately from the public Article and accepts only a unit target', async () => {
  const article = await run(Effect.flatMap(people, ({ alice }) => alice(articles.create(draft('Read')))))
  const snapshot = { article, id: 1, views: 0 }
  const covered = { ...article, coverUrl: '/covers/version.png' }
  expect(Schema.decodeUnknownSync(Article.schema)({ ...covered, revision: 'private', coverKey: 'secret' })).toEqual(
    covered,
  )
  expect(Schema.decodeUnknownSync(ReadingSnapshot)(snapshot)).toEqual(snapshot)
  expect(Schema.decodeUnknownSync(Article.schema)({ ...article, id: 1, views: 10 })).toEqual(article)
  expect(Schema.is(ReadingRequest)({ slug: '' })).toBe(false)
  expect(Schema.is(ReadingRequest)({ slug: 'read' })).toBe(true)
  for (const patch of [{ views: -1 }, { views: 0.1 }, { id: 0 }, { id: 0.2 }, { article: { ...article, author: {} } }])
    expect(Schema.is(ReadingSnapshot)({ ...snapshot, ...patch })).toBe(false)
  const decode = Schema.decodeUnknownSync(ViewIncrement)
  expect(decode({ id: 1 })).toEqual({ id: 1 })
  for (const patch of [{ id: 0 }, { id: -1 }, { id: 1.5 }, { amount: 1 }, { total: 0 }, { reader: 'me' }])
    expect(() => decode({ id: 1, ...patch })).toThrow()
})

const anon = actingAs(undefined)

const user = (username: string) => userFactory.create({ username })
const draft = (title: string, tagList?: ReadonlyArray<string>) => ({ title, description: 'd', body: 'b', tagList })

/** Alice and Bob, signed in. */
const people = Effect.all({
  alice: Effect.map(user('alice'), (u) => actingAs(u.token)),
  bob: Effect.map(user('bob'), (u) => actingAs(u.token)),
})

it('two Workers prune only unused tags once each night, including a restart within the tick minute', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nightly-'))
  const file = join(dir, 'conduit.db')
  const hour = 3600000
  const runtimes = new Set<{ dispose(): Promise<void> }>()
  const open = async (worker: boolean, at: number) => {
    const clock = Layer.effectDiscard(TestClock.setTime(at)).pipe(Layer.provideMerge(TestClock.layer()))
    const runtime = ManagedRuntime.make(
      Layer.merge(nightly, prune).pipe(
        Layer.provideMerge(Layer.merge(jobsLayer({ worker, pollInterval: '1 hour' }), articleRepository)),
        Layer.provideMerge(DbLive(file)),
        Layer.provideMerge(clock),
      ),
    )
    runtimes.add(runtime)
    await runtime.context()
    return runtime
  }
  try {
    await Effect.runPromise(
      Effect.gen(function* () {
        const author = yield* user('alice')
        yield* actingAs(author.token)(articles.create(draft('River', ['water'])))
        const sql = yield* Db
        yield* sql`INSERT INTO tags (name) VALUES ('unused')`
        yield* sql`CREATE TABLE prunes (id INTEGER)`
        yield* sql`CREATE TRIGGER count_prune AFTER INSERT ON sleek_jobs WHEN NEW.tag = 'PruneTags'
        BEGIN INSERT INTO prunes VALUES (NEW.id); END`
      }).pipe(Effect.provide(testAppOn(file))),
    )
    const web = await open(false, 0)
    const check = async (ticks: number[]) =>
      web.runPromise(
        Effect.gen(function* () {
          const sql = yield* Db
          expect(yield* sql`SELECT name,tick FROM sleek_schedule_ticks ORDER BY tick`).toEqual(
            ticks.map((tick) => ({ name: 'PruneTags@0 3 * * *', tick })),
          )
          expect(yield* sql`SELECT * FROM prunes`).toHaveLength(ticks.length)
          expect(yield* queued(PruneTags)).toEqual([])
          expect(yield* sql`SELECT name FROM tags ORDER BY name`).toEqual(
            ticks.length ? [{ name: 'water' }] : [{ name: 'unused' }, { name: 'water' }],
          )
        }),
      )
    await web.runPromise(TestClock.adjust('4 hours'))
    await check([])
    // Offset hourly polls from the tick so the first poll follows the claim within that minute.
    const first = await open(true, 4 * hour + 500)
    let second = await open(true, 4 * hour + 500)
    const advance = (at: number) =>
      Promise.all([first, second].map((runtime) => runtime.runPromise(TestClock.setTime(at))))
    await advance(27 * hour + 1000)

    await check([27 * hour])
    await second.dispose()
    runtimes.delete(second)
    second = await open(true, 27 * hour + 2000)
    await advance(27 * hour + 3000)
    await check([27 * hour])
    await advance(52 * hour)
    await check([27 * hour, 51 * hour])
  } finally {
    await Promise.all(Array.from(runtimes, (runtime) => runtime.dispose()))
    rmSync(dir, { recursive: true, force: true })
  }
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

  it('refuses a tag the Tag Model refuses, saving neither the article nor any tag', async () => {
    const long = 'x'.repeat(101)
    const result = await run(
      Effect.gen(function* () {
        const { alice } = yield* people
        const refused = yield* Effect.flip(alice(articles.create(draft('Tagged', ['fine', long]))))
        const db = yield* Db
        const [stored] = yield* db<{ articles: number; tags: number }>`SELECT
          (SELECT CAST(count(*) AS INTEGER) FROM articles) AS articles, (SELECT CAST(count(*) AS INTEGER) FROM tags) AS tags`
        const kept = yield* alice(articles.create(draft('Kept', ['fine'])))
        const edit = yield* Effect.flip(alice(articles.update(kept.slug, { tagList: [long] })))
        return { refused, stored, edit, after: (yield* alice(articles.get(kept.slug))).tagList }
      }),
    )
    expect(result.refused).toMatchObject({
      _tag: 'ValidationError',
      errors: { 'tagList.1': ['must be at most 100 characters'] },
    })
    expect(result.stored).toEqual({ articles: 0, tags: 0 })
    expect(result.edit).toMatchObject({ _tag: 'ValidationError' })
    expect(result.after).toEqual(['fine'])
  })

  it('suffixes a colliding slug, and a new title regenerates it', async () => {
    const slugs = await run(function* () {
      const { alice } = yield* people
      const first = yield* alice(articles.create(draft('Same')))
      const second = yield* alice(articles.create(draft('same!')))
      const third = yield* alice(articles.create(draft('Same')))
      const retitled = yield* alice(articles.update(second.slug, { title: 'Other' }))
      const kept = yield* alice(articles.update(third.slug, { title: 'Same' }))
      return [first.slug, second.slug, third.slug, retitled.slug, kept.slug, (yield* anon(articles.get('other'))).slug]
    })
    expect(slugs).toEqual(['same', 'same-2', 'same-3', 'other', 'same-3', 'other'])
  })

  it('updates only the given fields and stamps updatedAt', async () => {
    const [before, after] = await run(function* () {
      const { alice } = yield* people
      const before = yield* alice(articles.create(draft('T', ['x'])))
      yield* TestClock.adjust(1000)
      return [before, yield* alice(articles.update('t', { body: 'new' }))] as const
    })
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
    const error = await run(function* () {
      const ops = yield* people
      yield* ops.alice(articles.create(draft('T')))
      return yield* Effect.flip(op(ops) as Effect.Effect<unknown, unknown, Db | AuthSecret>)
    })
    expect(error).toMatchObject(expected)
  })
})

type Ops = Effect.Success<typeof people>

describe('list and feed', () => {
  /**
   * Alice writes a (tag x) then c (tags x, y); Bob writes b (tag x) between them; Bob favorites c. A day apart, from
   * 1970-01-01 (the test clock's start).
   */
  function* seeded() {
    const ops = yield* people
    yield* ops.alice(articles.create(draft('a', ['x'])))
    yield* TestClock.adjust('1 day')
    yield* ops.bob(articles.create(draft('b', ['x'])))
    yield* TestClock.adjust('1 day')
    yield* ops.alice(articles.create(draft('c', ['x', 'y'])))
    yield* ops.bob(articles.favorite('c'))
    return ops
  }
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
    expect(
      slugsOf(
        await run(function* () {
          yield* seeded()
          return yield* anon(articles.list(query))
        }),
      ),
    ).toEqual(expected)
  })

  it('orders articles created at the same instant by id, newest first', async () => {
    const list = await run(function* () {
      const { alice } = yield* people
      for (const t of ['one', 'two', 'three']) yield* alice(articles.create(draft(t)))
      return yield* anon(articles.list({}))
    })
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
    const [list, error] = await run(function* () {
      const { bob } = yield* seeded()
      yield* bob(follow('alice'))
      return [yield* bob(articles.feed({})), yield* Effect.flip(anon(articles.feed({})))] as const
    })
    expect(slugsOf(list)).toEqual([['c', 'a'], 2])
    expect(list.articles[0]!.author.following).toBe(true)
    expect(error._tag).toBe('Unauthorized')
  })

  it('lists the tags in use, sorted', async () => {
    expect(
      await run(function* () {
        yield* seeded()
        return yield* articles.tags()
      }),
    ).toEqual(['x', 'y'])
  })

  it('a queued prune removes the tags no article uses and keeps the rest', async () => {
    const left = await run(function* () {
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
    })
    expect(left).toEqual([['x', 'y'], 1, ['y']])
  })

  it('the cached tags list is dropped when an article is written', async () => {
    const seen = await run(function* () {
      const { alice } = yield* people
      const seen = [yield* articles.tags()]
      yield* alice(articles.create(draft('T', ['x'])))
      seen.push(yield* articles.tags())
      yield* alice(articles.update('t', { tagList: ['y'] }))
      seen.push(yield* articles.tags())
      yield* alice(articles.delete('t'))
      return [...seen, yield* articles.tags()]
    })
    expect(seen).toEqual([[], ['x'], ['y'], []])
  })

  it('round-trips any tag text through the article, the tags list and the tag filter', async () => {
    const odd = 'a\u001fb,"c"'
    const [article, all, filtered] = await run(function* () {
      const { alice } = yield* people
      const article = yield* alice(articles.create(draft('T', [odd, 'a'])))
      return [article, yield* articles.tags(), yield* anon(articles.list({ tag: odd }))] as const
    })
    expect(article.tagList).toEqual(['a', odd])
    expect(all).toEqual(['a', odd])
    expect(filtered.articlesCount).toBe(1)
  })
})

describe('favorites and viewer-relative flags', () => {
  it('favorites idempotently with a COUNT-derived count, relative to the viewer', async () => {
    const seen = await run(function* () {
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
    })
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
    const left = await run(function* () {
      const { alice, bob } = yield* people
      yield* alice(articles.create(draft('T', ['x'])))
      yield* bob(articles.favorite('t'))
      yield* bob(addComment({ slug: 't', comment: { body: 'hi' } }))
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
    })
    expect(left).toEqual({ articles: 0, links: 0, favorites: 0, comments: 0, tags: [], get: 'NotFound' })
  })
})

describe('factories and the demo seed', () => {
  it('a factory publishes numbered articles as the viewer', async () => {
    const list = await run(function* () {
      const { alice } = yield* people
      yield* alice(articleFactory.createMany(2, { tagList: ['x'] }))
      return yield* anon(articles.list({}))
    })
    expect(list.articles.map((a) => [a.title, a.tagList, a.author.username])).toEqual([
      [expect.stringMatching(/^Article \d+$/), ['x'], 'alice'],
      [expect.stringMatching(/^Article \d+$/), ['x'], 'alice'],
    ])
  })

  it('the demo seed writes three writers who follow each other, with two articles each, once', async () => {
    const result = await run(function* () {
      const first = yield* seed(demoSeeders)
      const again = yield* seed(demoSeeders)
      const list = yield* anon(articles.list({ limit: 20 }))
      const sql = yield* Db
      const [follows] = yield* sql<{ n: number }>`SELECT COUNT(*) AS n FROM follows`
      return [first, again, list.articlesCount, new Set(list.articles.map((a) => a.author.username)), follows!.n]
    })
    expect(result).toEqual([['0001_demo'], [], 6, new Set(['ada', 'grace', 'linus']), 6])
  })
})

it('on the server, Article reads and writes through the database as the caller, with no RPC or Store', async () => {
  await run(
    Effect.gen(function* () {
      const { alice, bob } = yield* people
      const created = yield* alice(
        Article.create({ title: 'Server side', description: 'd', body: 'b', tagList: ['x'] }),
      )
      expect(created).toMatchObject({ slug: 'server-side', tagList: ['x'], author: { username: 'alice' } })
      expect((yield* Article.find('server-side')).title).toBe('Server side')
      expect((yield* Article.where({ author: 'alice' })).articlesCount).toBe(1)
      expect((yield* Effect.flip(bob(Article.delete('server-side'))))._tag).toBe('Forbidden')
      expect((yield* Effect.flip(Article.update('server-side', { body: 'anon' })))._tag).toBe('Unauthorized')
      yield* alice(Article.delete('server-side'))
      expect((yield* Effect.flip(Article.find('server-side')))._tag).toBe('NotFound')
    }),
  )
})
