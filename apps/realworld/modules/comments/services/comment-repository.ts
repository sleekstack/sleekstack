import { Repository } from '@sleekstack/model/server'
import { Effect } from 'effect'
import { sql } from 'kysely'
import { CommentModel, models, type Tables } from '../../shared/models'

const one = sql<number>`1`.as('one')

/**
 * The comments' Repository: the default `get`, `create` and `delete` look up, add and remove one comment; its own
 * queries join each comment with its author.
 */
export class CommentRepository extends Repository<CommentRepository, Tables>()(CommentModel, undefined, { models }) {
  private selectComments(viewer: number | null, articleId: number, commentId?: number) {
    return this.run(
      this.query
        .selectFrom('comments as c')
        .innerJoin('users as u', 'u.id', 'c.authorId')
        .select(['c.id', 'c.body', 'c.createdAt', 'c.updatedAt', 'u.username', 'u.bio', 'u.image'])
        // `= null` never holds, so an anonymous viewer follows nobody. SQLite answers 0 or 1.
        .select(({ exists, selectFrom }) =>
          exists(
            selectFrom('follows as w')
              .whereRef('w.followedId', '=', 'c.authorId')
              .where('w.followerId', '=', sql<number>`${viewer}`)
              .select(one),
          )
            .$castTo<boolean | number>()
            .as('following'),
        )
        .where('c.articleId', '=', articleId)
        .$if(commentId !== undefined, (q) => q.where('c.id', '=', commentId!))
        .orderBy('c.createdAt', 'desc')
        .orderBy('c.id', 'desc'),
    )
  }

  listForArticle(articleId: number, viewerId: number | null) {
    return this.selectComments(viewerId, articleId)
  }
  // This reads back a just-created comment. A missing row is a defect, not a NotFound failure.
  *getForArticle(articleId: number, commentId: number, viewerId: number) {
    const [comment] = yield* this.selectComments(viewerId, articleId, commentId)
    return comment!
  }

  *notificationFor(commentId: number) {
    const rows = yield* this.run(
      this.query
        .selectFrom('comments as c')
        .innerJoin('articles as a', 'a.id', 'c.articleId')
        .innerJoin('users as commenter', 'commenter.id', 'c.authorId')
        .innerJoin('users as recipient', 'recipient.id', 'a.authorId')
        .select([
          'commenter.username as commenter',
          'a.authorId as recipientId',
          'recipient.email',
          'a.slug',
          'a.title',
        ])
        .where('c.id', '=', commentId)
        .whereRef('c.authorId', '<>', 'a.authorId'),
    )
    return rows.at(0)
  }
}

/** A comment joined with its author's columns and whether the viewer follows them: what `CommentSerializer` reads. */
export type CommentRow = Effect.Success<ReturnType<CommentRepository['listForArticle']>>[number]
