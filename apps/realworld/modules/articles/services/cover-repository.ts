import { Repository } from '@sleekstack/model/server'
import { sql } from 'kysely'
import { models, RetiredCoverModel, type Tables } from '../../shared/models'

const one = sql<number>`1`.as('found')

/**
 * The covers' Repository: the retired keys waiting for deletion, and whether an article or a Saved draft still names a
 * key. Only `Covers` calls it.
 */
export class CoverRepository extends Repository<CoverRepository, Tables>()(RetiredCoverModel, undefined, { models }) {
  *retire(key: string) {
    yield* this.run(
      this.insertInto()
        .values({ coverKey: key })
        .onConflict((conflict) => conflict.doNothing()),
    )
  }

  *retireDrafts(articleId: number) {
    yield* this.run(
      this.insertInto()
        .columns(['coverKey'])
        .expression(
          this.query
            .selectFrom('drafts')
            .select('coverKey')
            .where('articleId', '=', articleId)
            .where('coverKey', 'is not', null)
            .$narrowType<{ coverKey: string }>(),
        )
        .onConflict((conflict) => conflict.doNothing()),
    )
  }

  /** The retired keys no article and no draft names any more. */
  *unused() {
    const rows = yield* this.run(
      this.selectFrom()
        .select('coverKey')
        .where(({ not, exists, selectFrom }) =>
          not(exists(selectFrom('articles').whereRef('articles.coverKey', '=', 'retired_covers.coverKey').select(one))),
        )
        .where(({ not, exists, selectFrom }) =>
          not(exists(selectFrom('drafts').whereRef('drafts.coverKey', '=', 'retired_covers.coverKey').select(one))),
        ),
    )
    return rows.map(({ coverKey }) => coverKey)
  }

  *forget(key: string) {
    yield* this.run(this.deleteFrom().where('coverKey', '=', key))
  }

  *isPublished(key: string) {
    const rows = yield* this.run(this.query.selectFrom('articles').select('id').where('coverKey', '=', key).limit(1))
    return rows.length !== 0
  }

  /** Whether `key` is the cover of `authorId`'s draft of a new article, or of their own article's draft. */
  *isPrivate(authorId: number, key: string) {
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
