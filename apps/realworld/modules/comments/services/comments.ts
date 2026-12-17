import { publish } from '@sleekstack/events'
import { authorize } from '@sleekstack/auth'
import { Service } from '@sleekstack/start'
import { Effect, Schema } from 'effect'
import { Forbidden, NotFound } from '../../../errors'
import { Comment, CommentAdded, CommentSerializer, type NewComment, validateNewComment } from '..'
import { ProfileSerializer } from '../../identity'
import { Articles, now, viewerId } from '../../articles/services/articles'
import { requireViewer } from '../../identity/services/identity'
import { type CommentRow, CommentRepository } from './comment-repository'
import { commentPolicy } from './policy'

const decodeComment = Schema.decodeUnknownSync(Comment)

/** A joined comment row as the viewer sees it, through its Serializer and its author's. */
const toComment = (row: CommentRow) =>
  decodeComment(
    CommentSerializer.serialize(row, {
      author: ProfileSerializer.serialize(row, { following: Boolean(row.following) }),
    }),
  )

/**
 * The comments on Conduit's articles: what the comments routes and the RPC File call, so both refuse alike. It is
 * built over the Repository and `Articles` once; `Comments.Default` is the Layer.
 */
export class Comments extends Service<Comments>()('realworld/server/Comments', {
  comments: CommentRepository,
  articles: Articles,
}) {
  /** The comments on the article at `slug`, newest first; reading is public. */
  *list(slug: string) {
    const { id } = yield* this.articles.at(slug)
    const rows = yield* this.comments.listForArticle(id, yield* viewerId).pipe(Effect.orDie)
    return rows.map(toComment)
  }

  /** Adds the signed-in viewer's comment to the article at `slug`, and tells its author. */
  *add(slug: string, comment: NewComment) {
    const viewer = yield* requireViewer
    const { body } = yield* validateNewComment(comment)
    const { id } = yield* this.articles.at(slug)
    const at = yield* now
    const { id: commentId } = yield* this.comments
      .create({ articleId: id, authorId: viewer.id, body, createdAt: at, updatedAt: at })
      .pipe(Effect.orDie)
    yield* publish(new CommentAdded({ commentId, articleId: id, authorId: viewer.id }))
    return toComment(yield* this.comments.getForArticle(id, commentId, viewer.id).pipe(Effect.orDie))
  }

  /** Deletes the viewer's own comment `id` on the article at `slug`; another's is `Forbidden`. */
  *delete(slug: string, id: number) {
    const viewer = yield* requireViewer
    const article = yield* this.articles.at(slug)
    const target = yield* this.comments.get({ articleId: article.id, id }).pipe(Effect.orDie)
    if (!target) return yield* new NotFound({ resource: 'comment' })
    yield* authorize(commentPolicy, viewer, 'delete', target).pipe(
      Effect.mapError(() => new Forbidden({ errors: { comment: ['is not yours'] } })),
    )
    // All three ids are in the filter, so a reused id or a moved comment is left alone.
    yield* this.comments.delete({ id, articleId: target.articleId, authorId: target.authorId }).pipe(Effect.orDie)
  }
}
