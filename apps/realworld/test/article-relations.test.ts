import { articleDatabases, runArticles } from './article-database'
import { Effect } from 'effect'
import { createTableRelationsHelpers, extractTablesRelationalConfig, normalizeRelation } from 'drizzle-orm'
import { pgRelations, pgSchema, sqliteRelations, sqliteSchema } from '../modules/shared/services/article-schema'
import { Statement } from 'effect/sql'
import { expect, it } from 'vitest'
import { Db } from '../modules/shared/services/db'
import { articles } from './articles-effects'
import { actingAs } from './support'

it('maps each Dialect to the author and both ends of the tag link', () => {
  for (const schema of [
    { ...pgSchema, ...pgRelations },
    { ...sqliteSchema, ...sqliteRelations },
  ]) {
    const { tables, tableNamesMap } = extractTablesRelationalConfig(schema, createTableRelationsHelpers)
    for (const [source, key, field, reference] of [
      ['articles', 'author', schema.articles.author_id, schema.users.id],
      ['articles', 'links', schema.articles.id, schema.articleTags.article_id],
      ['articleTags', 'tag', schema.articleTags.tag_id, schema.tags.id],
    ] as const) {
      const link = normalizeRelation(tables, tableNamesMap, tables[source]!.relations[key]!)
      expect(link.fields[0]).toBe(field)
      expect(link.references[0]).toBe(reference)
    }
  }
})

for (const [name, url] of articleDatabases) {
  for (const distribution of ['shared', 'distinct'] as const) {
    it.skipIf(!url)(`${name} ${distribution} authors: full relations in two reads`, async () => {
      await runArticles(url!)(
        Effect.gen(function* () {
          const db = yield* Db
          const day = distribution === 'shared' ? '2031-03-01' : '2031-03-02'
          const expected = []
          for (let i = 0; i < 50; i++) {
            const slug = `${distribution}-${i}`
            const username =
              distribution === 'shared' && i < 2
                ? 'shared-0'
                : distribution === 'shared'
                  ? `shared-${(i % 3) + 1}`
                  : slug
            const tagList = i === 1 || i >= 47 ? [] : i % 2 === 0 ? ['common', slug] : [slug]
            expected.push({ slug, username, tagList })
            yield* db`INSERT INTO users (username,email,password_hash) VALUES (${username},${username},'h') ON CONFLICT DO NOTHING`
            yield* db`INSERT INTO articles (slug,title,description,body,author_id,created_at,updated_at) SELECT ${slug},'t','d','b',id,${day + 'T00:' + String(49 - i).padStart(2, '0') + ':00.000Z'},'' FROM users WHERE username=${username}`
            for (const tag of tagList) {
              yield* db`INSERT INTO tags(name) VALUES (${tag}) ON CONFLICT DO NOTHING`
              yield* db`INSERT INTO article_tags SELECT a.id,t.id FROM articles a,tags t WHERE a.slug=${slug} AND t.name=${tag}`
            }
          }
          const empty = yield* actingAs(undefined)(articles.list({ author: 'absent' }))
          expect(empty).toEqual({ articles: [], articlesCount: 0 })
          for (const [limit, offset] of [
            [3, 0],
            [1, 0],
            [10, 0],
            [50, 0],
            [2, 1],
            [2, 3],
            [3, 47],
            [1, 50],
          ] as const) {
            let statements = 0
            const page = yield* actingAs(undefined)(articles.list({ since: day, until: day, limit, offset })).pipe(
              Effect.provideService(Statement.CurrentTransformer, (statement) => {
                statements++
                return Effect.succeed(statement)
              }),
            )
            expect(page.articlesCount).toBe(50)
            expect(
              page.articles.map(({ slug, author, tagList }) => ({ slug, username: author.username, tagList })),
            ).toEqual(expected.slice(offset, offset + limit))
            expect(statements, `${name}/${distribution}/${limit}/${offset}`).toBe(2)
          }
        }),
      )
    })
  }
}
