import { articleDatabases, runArticles } from './article-database'
import { eq } from 'drizzle-orm'
import { Effect } from 'effect'
import { expect, it } from 'vitest'
import { follow } from '../modules/identity/services/identity'
import { pgSchema, sqliteSchema } from '../modules/shared/services/article-schema'
import { Db } from '../modules/shared/services/db'
import { articles } from './articles-effects'
import { coverAuthors } from './support'

function comparisons() {
  eq(sqliteSchema.articles.author_id, 7)
  // @ts-expect-error SQLite has no author column.
  eq(sqliteSchema.articles.author, 7)
  // @ts-expect-error SQLite author keys are numeric.
  eq(sqliteSchema.articles.author_id, '7')

  eq(pgSchema.articles.author_id, 7)
  // @ts-expect-error Postgres has no author column.
  eq(pgSchema.articles.author, 7)
  // @ts-expect-error Postgres author keys are numeric.
  eq(pgSchema.articles.author_id, '7')
}

for (const [name, url] of articleDatabases) {
  it.skipIf(!url)(`${name} applies only pagination to the followed feed`, async () => {
    await runArticles(url!)(
      Effect.gen(function* () {
        const { author, other } = yield* coverAuthors
        for (const title of ['one', 'two', 'three'])
          yield* author(articles.create({ title, description: 'd', body: 'b' }))
        yield* other(follow('writer'))
        const page = { limit: 1, offset: 1 }
        for (const query of [
          { ...page, author: 'reader', tag: 'absent', favorited: 'reader' },
          { ...page, since: 'invalid', until: 'invalid' },
        ]) {
          const feed = yield* other(articles.feed(query))
          expect(feed.articlesCount).toBe(3)
          expect(feed.articles.map((article) => article.slug)).toEqual(['two'])
        }
      }),
    )
  })

  it.skipIf(!url)(`${name} validates list dates before pagination`, async () => {
    await runArticles(url!)(
      Effect.gen(function* () {
        const { visitor } = yield* coverAuthors
        for (const field of ['since', 'until'] as const) {
          const query = { [field]: '2026-02-30', limit: 'invalid', offset: 'invalid' }
          const error = yield* Effect.flip(visitor(articles.list(query)))
          expect(error).toMatchObject({ _tag: 'ValidationError', errors: { [field]: ['must be a day, YYYY-MM-DD'] } })
        }
      }),
    )
  })
  it.skipIf(!url)(`${name} checks ownership and rolls back failed tag links`, async () => {
    await runArticles(url!)(
      Effect.gen(function* () {
        const db = yield* Db
        const { author, other, visitor } = yield* coverAuthors
        const draft = { title: 'First', description: 'd', body: 'b', tagList: ['old'] }
        const first = yield* author(articles.create(draft))
        expect(yield* visitor(articles.get(first.slug))).toEqual(first)
        expect((yield* Effect.flip(other(articles.update(first.slug, { body: 'x' }))))._tag).toBe('Forbidden')
        expect((yield* Effect.flip(other(articles.delete(first.slug))))._tag).toBe('Forbidden')
        expect(yield* visitor(articles.get(first.slug))).toEqual(first)
        yield* db`CREATE UNIQUE INDEX test_one_tag ON article_tags(article_id)`
        const invalid = { ...draft, title: 'Failed', tagList: ['a-new', 'z-new'] }
        for (const save of [articles.create(invalid), articles.update(first.slug, invalid)]) {
          const exit = yield* Effect.exit(author(save))
          expect(exit._tag).toBe('Failure')
          expect(String(exit)).toMatch(/test_one_tag|article_tags.article_id/)
          expect(yield* visitor(articles.get(first.slug))).toEqual(first)
          expect(yield* db`SELECT slug FROM articles WHERE title = 'Failed'`).toEqual([])
          expect(yield* db`SELECT name FROM tags WHERE name IN ('a-new','z-new')`).toEqual([])
        }
        yield* db`DROP INDEX test_one_tag`
        const changed = yield* author(articles.update(first.slug, { title: 'Changed', tagList: ['fresh'] }))
        expect(changed).toMatchObject({ slug: 'changed', tagList: ['fresh'] })
        expect(yield* visitor(articles.get('changed'))).toEqual(changed)
        expect((yield* author(articles.update('changed', { tagList: [] }))).tagList).toEqual([])
        yield* author(articles.delete('changed'))
        expect((yield* Effect.flip(visitor(articles.get('changed'))))._tag).toBe('NotFound')
      }),
    )
  })

  it.skipIf(!url)(`${name} traverses tied dates in either direction`, async () => {
    await runArticles(url!)(
      Effect.gen(function* () {
        const db = yield* Db
        const { author, other, visitor } = yield* coverAuthors
        const draft = { description: 'd', body: 'b' }
        for (const title of ['one', 'two', 'three', 'four', 'five']) yield* author(articles.create({ ...draft, title }))
        yield* other(articles.create({ ...draft, title: 'foreign' }))
        yield* db`UPDATE articles SET created_at='2001-01-01' WHERE slug IN ('two','three')`
        for (const order of ['asc', 'desc'] as const) {
          const expected = ['one', 'four', 'five', 'two', 'three']
          if (order === 'desc') expected.reverse()
          for (const offset of [4, 0, 2, 6]) {
            const page = yield* visitor(articles.list({ author: 'writer', limit: 2, offset }, order))
            expect(page.articlesCount).toBe(5)
            expect(page.articles.map((a) => a.slug)).toEqual(expected.slice(offset, offset + 2))
          }
        }
      }),
    )
  })
}
