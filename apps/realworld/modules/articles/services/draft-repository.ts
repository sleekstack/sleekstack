import { Repository } from '@sleekstack/model/server'
import { type Selectable, sql } from 'kysely'
import { DraftModel, models, type Tables } from '../../shared/models'

type DraftRecord = Selectable<Tables['drafts']>
export type DraftRow = Omit<DraftRecord, 'authorId' | 'target' | 'updatedAt'>

const one = sql<number>`1`.as('found')

/** The drafts' Repository: the default `get` reads one draft; its own queries also keep the retired cover references. */
export class DraftRepository extends Repository<DraftRepository, Tables>()(DraftModel, undefined, { models }) {
  *upsert(authorId: number, target: string, values: DraftRow & { updatedAt: string }) {
    yield* this.run(
      this.insertInto()
        .values({ ...values, authorId, target })
        .onConflict((conflict) => conflict.columns(['authorId', 'target']).doUpdateSet(values)),
    )
  }

  *tagNames(articleId: number) {
    const rows = yield* this.run(
      this.query
        .selectFrom('tags')
        .innerJoin('article_tags', 'article_tags.tagId', 'tags.id')
        .select('tags.name')
        .where('article_tags.articleId', '=', articleId)
        .orderBy('tags.name'),
    )
    return rows.map(({ name }) => name)
  }

  *retire(key: string) {
    yield* this.run(
      this.query
        .insertInto('retired_covers')
        .values({ coverKey: key })
        .onConflict((conflict) => conflict.doNothing()),
    )
  }

  *unusedCovers() {
    const rows = yield* this.run(
      this.query
        .selectFrom('retired_covers as r')
        .select('r.coverKey')
        .where(({ not, exists, selectFrom }) =>
          not(exists(selectFrom('articles').whereRef('articles.coverKey', '=', 'r.coverKey').select(one))),
        )
        .where(({ not, exists, selectFrom }) =>
          not(exists(selectFrom('drafts').whereRef('drafts.coverKey', '=', 'r.coverKey').select(one))),
        ),
    )
    return rows.map(({ coverKey }) => coverKey)
  }

  *deleteRetiredCover(key: string) {
    yield* this.run(this.query.deleteFrom('retired_covers').where('coverKey', '=', key))
  }

  *renameTarget(articleId: number, nextSlug: string) {
    yield* this.run(this.updateTable().set({ target: nextSlug }).where('articleId', '=', articleId))
  }

  *retireArticleCovers(articleId: number) {
    yield* this.run(
      this.query
        .insertInto('retired_covers')
        .columns(['coverKey'])
        .expression(
          this.selectFrom().select('coverKey').where('articleId', '=', articleId).where('coverKey', 'is not', null),
        )
        .onConflict((conflict) => conflict.doNothing()),
    )
  }

  *hasPrivateCover(authorId: number, key: string) {
    const rows = yield* this.run(
      this.query
        .selectFrom('drafts as d')
        .leftJoin('articles as a', 'a.id', 'd.articleId')
        .select(one)
        .where('d.authorId', '=', authorId)
        .where('d.coverKey', '=', key)
        .where(({ eb, and, or }) =>
          or([
            and([eb('d.target', '=', ''), eb('d.articleId', 'is', null)]),
            and([eb('a.authorId', '=', eb.ref('d.authorId')), eb('a.slug', '=', eb.ref('d.target'))]),
          ]),
        )
        .limit(1),
    )
    return rows.length > 0
  }
}
