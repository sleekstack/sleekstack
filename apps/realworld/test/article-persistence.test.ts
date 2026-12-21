import { testRunner } from '@sleekstack/testing'
import { Effect, Layer } from 'effect'
import { expect, it } from 'vitest'
import { ArticleRepository } from '../modules/articles/services/article-repository'
import { CoverRepository } from '../modules/articles/services/cover-repository'
import { DraftRepository } from '../modules/articles/services/draft-repository'
import { CommentRepository } from '../modules/comments/services/comment-repository'
import { Db, DbLive } from '../modules/shared/services/db'

const databases = [
  ['SQLite', ':memory:'],
  ['Postgres', process.env.CONDUIT_ARTICLE_TEST_POSTGRES_URL],
] as const

const verify =
  (url: string) =>
  (
    scenario: Effect.Effect<
      void,
      unknown,
      Db | ArticleRepository | CoverRepository | DraftRepository | CommentRepository
    >,
  ) =>
    testRunner(
      Layer.provideMerge(
        Layer.mergeAll(
          ArticleRepository.Default,
          CoverRepository.Default,
          DraftRepository.Default,
          CommentRepository.Default,
        ),
        DbLive(url),
      ),
    )(
      Effect.gen(function* () {
        const db = yield* Db
        const rollback = Symbol()
        yield* scenario.pipe(
          Effect.andThen(Effect.fail(rollback)),
          db.withTransaction,
          Effect.catchIf(
            (error) => error === rollback,
            () => Effect.void,
          ),
        )
      }),
    )

const addUser = (db: Db, username: string) =>
  db<{ id: number }>`INSERT INTO users (username, email, password_hash)
    VALUES (${username}, ${`${username}@conduit.test`}, 'unused') RETURNING id`.pipe(Effect.map(([row]) => row!.id))

const addArticle = (db: Db, author: number, slug: string, date: string, cover: string | null = null) =>
  db`INSERT INTO articles (author_id, slug, title, description, body, created_at, updated_at, cover_key)
    VALUES (${author}, ${slug}, ${slug}, 'd', 'b', ${date}, ${date}, ${cover})`

for (const [name, url] of databases) {
  it.skipIf(!url)(`${name} returns app values from comment joins and both draft upsert branches`, async () => {
    await verify(url!)(
      Effect.gen(function* () {
        const db = yield* Db
        const authorId = yield* addUser(db, 'field-writer')
        const at = '2026-01-01T00:00:00.001Z'
        yield* addArticle(db, authorId, 'model-fields', at)
        const [article] = yield* db<{ id: number }>`SELECT id FROM articles WHERE slug = 'model-fields'`
        const articleId = article!.id
        const comments = yield* CommentRepository
        const first = yield* comments.create({ authorId, articleId, body: 'first', createdAt: at, updatedAt: at })
        const later = '2026-01-01T00:00:00.002Z'
        const second = yield* comments.create({
          authorId,
          articleId,
          body: 'second',
          createdAt: later,
          updatedAt: later,
        })
        expect(
          (yield* comments.listForArticle(articleId, null)).map(({ id, createdAt, updatedAt }) => ({
            id,
            createdAt,
            updatedAt,
          })),
        ).toEqual([
          { id: second.id, createdAt: second.createdAt, updatedAt: second.updatedAt },
          { id: first.id, createdAt: first.createdAt, updatedAt: first.updatedAt },
        ])
        const drafts = yield* DraftRepository
        const values = {
          articleId,
          updatedAt: at,
          title: '',
          description: '',
          body: '',
          revision: 'one',
          coverAction: 'keep',
          coverKey: null,
        } as const
        const tags = ['quoted "tag"', '🌱']
        const key = { authorId, target: 'model-fields' }
        const conflict = ['authorId', 'target'] as const
        yield* drafts.upsert({ ...values, ...key, tagList: tags }, { conflict })
        expect(yield* drafts.get({ authorId, target: 'model-fields' })).toMatchObject({ tagList: tags })
        yield* drafts.upsert({ ...values, ...key, tagList: [], revision: 'two' }, { conflict })
        expect(yield* drafts.get({ authorId, target: 'model-fields' })).toMatchObject({ tagList: [], revision: 'two' })
      }),
    )
  })
  it.skipIf(!url)(`${name} finds only covers on published articles`, async () => {
    await verify(url!)(
      Effect.gen(function* () {
        const db = yield* Db
        const covers = yield* CoverRepository
        const author = yield* addUser(db, 'writer')
        const date = '2026-01-01T00:00:00.000Z'
        yield* addArticle(db, author, 'published', date, 'article-images/published.webp')
        yield* db`INSERT INTO drafts (author_id, target, title, description, body, tag_list, updated_at, revision,
          cover_action, cover_key) VALUES (${author}, '', 'draft', 'd', 'b', '[]', ${date}, 'rev',
          'replace', 'article-images/draft.webp')`
        expect(yield* covers.isPublished('article-images/published.webp')).toBe(true)
        expect(yield* covers.isPublished('article-images/draft.webp')).toBe(false)
      }),
    )
  })

  it.skipIf(!url)(`${name} reads the newest digest entries from followed authors since the cutoff`, async () => {
    await verify(url!)(
      Effect.gen(function* () {
        const db = yield* Db
        const reader = yield* addUser(db, 'reader')
        const writer = yield* addUser(db, 'writer')
        yield* db`INSERT INTO follows (follower_id, followed_id) VALUES (${reader}, ${writer})`
        const since = '2026-01-02T00:00:00.000Z'
        yield* addArticle(db, writer, 'older', '2026-01-01T23:59:59.999Z')
        yield* addArticle(db, reader, 'not-followed', '2026-01-03T00:00:00.000Z')
        const entries = Array.from({ length: 21 }, (_, i) => `post-${i}`)
        for (const [i, slug] of entries.entries()) {
          yield* addArticle(db, writer, slug, new Date(Date.parse(since) + i * 1000).toISOString())
        }
        const articles = yield* ArticleRepository
        expect(yield* articles.digest(reader, since)).toEqual(
          entries
            .slice(1)
            .reverse()
            .map((slug) => ({ slug, title: slug, author: 'writer' })),
        )
        expect(yield* articles.digest(reader, '2026-01-02T00:00:19.000Z')).toEqual([
          { slug: 'post-20', title: 'post-20', author: 'writer' },
          { slug: 'post-19', title: 'post-19', author: 'writer' },
        ])
      }),
    )
  })
}
