import type { SqlError } from '@sleekstack/db'
import { Repository } from '@sleekstack/model/server'
import { Array as Arr, Effect } from 'effect'
import { type Insertable, sql } from 'kysely'
import type { Article, ArticleQuery } from '..'
import { ArticleModel, models, type Tables } from '../../shared/models'

type Selection = Pick<ArticleQuery, 'author' | 'tag' | 'favorited' | 'since'> & {
  before?: string
  follower?: number
  slug?: string
  order?: 'asc' | 'desc'
  limit: number
  offset: number
}
type DigestRow = Pick<Article, 'slug' | 'title'> & { author: string }

const one = sql<number>`1`.as('one')
const count = sql<number>`cast(count(*) as integer)`

/**
 * The articles' Repository: the default `create`, `update` and `delete` write one article; its own queries join authors,
 * tags, favorites and follows.
 */
export class ArticleRepository extends Repository<ArticleRepository, Tables>()(ArticleModel, undefined, { models }) {
  selectArticles(viewer: number | null, s: Selection) {
    const query = this.query
    const names =
      this.dialect === 'pg'
        ? sql<string>`coalesce(json_agg(t.name), '[]')::text`
        : sql<string>`json_group_array(t.name)`
    // `= null` never holds, so an anonymous viewer has favorited and follows nothing.
    const viewerId = sql<number>`${viewer}`
    const filtered = query
      .selectFrom('articles as a')
      .innerJoin('users as u', 'u.id', 'a.authorId')
      .$if(s.slug !== undefined, (q) => q.where('a.slug', '=', s.slug!))
      .$if(s.author !== undefined, (q) => q.where('u.username', '=', s.author!))
      .$if(s.since !== undefined, (q) => q.where('a.createdAt', '>=', s.since!))
      .$if(s.before !== undefined, (q) => q.where('a.createdAt', '<', s.before!))
      .$if(s.tag !== undefined, (q) =>
        q.where(({ exists, selectFrom }) =>
          exists(
            selectFrom('article_tags as l')
              .innerJoin('tags as t', 't.id', 'l.tagId')
              .whereRef('l.articleId', '=', 'a.id')
              .where('t.name', '=', s.tag!)
              .select(one),
          ),
        ),
      )
      .$if(s.favorited !== undefined, (q) =>
        q.where(({ eb, exists, selectFrom }) =>
          exists(
            selectFrom('favorites as f')
              .whereRef('f.articleId', '=', 'a.id')
              .where(
                'f.userId',
                'in',
                eb.selectFrom('users as fu').select('fu.id').where('fu.username', '=', s.favorited!),
              )
              .select(one),
          ),
        ),
      )
      .$if(s.follower !== undefined, (q) =>
        q.where(({ eb, selectFrom }) =>
          eb(
            'a.authorId',
            'in',
            selectFrom('follows as w').select('w.followedId').where('w.followerId', '=', s.follower!),
          ),
        ),
      )
    const order = s.order === 'asc' ? 'asc' : 'desc'
    const rows = filtered
      .selectAll('a')
      .select(['u.username', 'u.bio', 'u.image'])
      .select(({ exists, selectFrom }) => [
        selectFrom('article_tags as l')
          .innerJoin('tags as t', 't.id', 'l.tagId')
          .whereRef('l.articleId', '=', 'a.id')
          .select(names.as('tags'))
          .$asScalar()
          .$notNull()
          .as('tags'),
        selectFrom('favorites as f')
          .whereRef('f.articleId', '=', 'a.id')
          .select(count.as('n'))
          .$asScalar()
          .$notNull()
          .as('favoritesCount'),
        // SQLite answers a condition as 0 or 1.
        exists(
          selectFrom('favorites as f')
            .whereRef('f.articleId', '=', 'a.id')
            .where('f.userId', '=', viewerId)
            .select(one),
        )
          .$castTo<boolean | number>()
          .as('favorited'),
        exists(
          selectFrom('follows as w')
            .whereRef('w.followedId', '=', 'a.authorId')
            .where('w.followerId', '=', viewerId)
            .select(one),
        )
          .$castTo<boolean | number>()
          .as('following'),
      ])
      .orderBy('a.createdAt', order)
      .orderBy('a.id', order)
      .limit(s.limit)
      .offset(s.offset)
    return { rows: this.run(rows), total: this.run(filtered.select(count.as('n'))) }
  }

  selectTarget(slug: string) {
    return this.run(this.selectFrom().select(['id', 'authorId']).where('slug', '=', slug))
  }

  selectOwnerTarget(slug: string) {
    return this.run(
      this.selectFrom()
        .select(['id', 'authorId', 'editorId', 'title', 'description', 'body', 'coverKey'])
        .where('slug', '=', slug)
        // The cover migration backfills editor IDs, and publishing always supplies one.
        .$narrowType<{ editorId: string }>(),
    )
  }

  selectTags() {
    return this.run(
      this.query
        .selectFrom('tags')
        .innerJoin('article_tags', 'article_tags.tagId', 'tags.id')
        .select('tags.name')
        .distinct()
        .orderBy('tags.name'),
    )
  }

  *favorite(values: Insertable<Tables['favorites']>) {
    yield* this.run(
      this.query
        .insertInto('favorites')
        .values(values)
        .onConflict((conflict) => conflict.doNothing()),
    )
  }

  *unfavorite({ userId, articleId }: Insertable<Tables['favorites']>) {
    yield* this.run(this.query.deleteFrom('favorites').where('userId', '=', userId).where('articleId', '=', articleId))
  }

  // The caller supplies normalized names and a transaction.
  *replaceTags(articleId: number, names: ReadonlyArray<string>) {
    yield* this.run(this.query.deleteFrom('article_tags').where('articleId', '=', articleId))
    // Keep each batch below the parameter limit on either Dialect.
    for (const batch of Arr.chunksOf(names, 500)) {
      const values = batch.map((name) => ({ name }))
      yield* this.run(
        this.query
          .insertInto('tags')
          .values(values)
          .onConflict((conflict) => conflict.doNothing()),
      )
      yield* this.run(
        this.query
          .insertInto('article_tags')
          .columns(['articleId', 'tagId'])
          .expression(
            this.query
              .selectFrom('tags')
              .select([sql<number>`cast(${articleId} as integer)`.as('articleId'), 'tags.id as tagId'])
              .where('tags.name', 'in', batch),
          ),
      )
    }
  }

  *incrementViews(id: number) {
    yield* this.run(
      this.updateTable()
        .set((eb) => ({ views: eb('views', '+', 1) }))
        .where('id', '=', id),
    )
  }

  lockAuthor(id: number) {
    return this.run(
      this.query
        .updateTable('users')
        .set((eb) => ({ id: eb.ref('id') }))
        .where('id', '=', id),
    )
  }

  *pruneTags() {
    yield* this.run(
      this.query
        .deleteFrom('tags')
        .where((eb) => eb('id', 'not in', eb.selectFrom('article_tags').select('article_tags.tagId'))),
    )
  }

  *hasPublishedCover(key: string) {
    const rows = yield* this.run(this.selectFrom().select('id').where('coverKey', '=', key).limit(1))
    return rows.length !== 0
  }

  digest(readerId: number, sinceIso: string): Effect.Effect<ReadonlyArray<DigestRow>, SqlError> {
    return this.run(
      this.query
        .selectFrom('articles as a')
        .innerJoin('users as u', 'u.id', 'a.authorId')
        .select(['a.slug', 'a.title', 'u.username as author'])
        .where('a.createdAt', '>=', sinceIso)
        .where(({ eb, selectFrom }) =>
          eb('a.authorId', 'in', selectFrom('follows').select('followedId').where('followerId', '=', readerId)),
        )
        .orderBy('a.createdAt', 'desc')
        .limit(20),
    )
  }
}

export type ArticleRow = Effect.Success<ReturnType<ArticleRepository['selectArticles']>['rows']>[number]
