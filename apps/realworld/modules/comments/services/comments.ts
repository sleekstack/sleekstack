import { publish } from '@sleekstack/events'
import { dispatch } from '@sleekstack/jobs'
import { Db } from '../../shared/services/db'
import { NotifyComment } from './notify-comment'
import { authorize } from '@sleekstack/auth'
import { RateLimits } from '@sleekstack/cache'
import { type ActionName, ActionSet } from '@sleekstack/start'
import { Effect, Schema } from 'effect'
import { Forbidden, NotFound, validateMappedFields } from '../../../errors'
import { Comment, CommentAdded, CommentRecord, CommentSerializer, type NewComment } from '..'
import { ProfileSerializer } from '../../identity'
import { Articles, now, viewerId } from '../../articles/services/articles'
import { requireViewer } from '../../identity/services/identity'

import { type CommentRow, CommentRepository } from './comment-repository'
import { commentPolicy } from './policy'

const decodeComment = Schema.decodeUnknownSync(Comment)
const validateNewComment = validateMappedFields(
  CommentRecord.createSchema,
  Schema.Struct({ body: CommentSerializer.input.fields.body }),
  (input) => input,
)

/** A joined comment row as the viewer sees it, through its Serializer and its author's. */
const toComment = (row: CommentRow) =>
  decodeComment(
    CommentSerializer.serialize(row, {
      author: ProfileSerializer.serialize(row, { following: Boolean(row.following) }),
    }),
  )

type Params = { readonly slug: string }
type DeleteTarget = { readonly id: number; readonly articleId: number; readonly authorId: number }

class SignedIn {
  *authorize(action: ActionName) {
    if (action !== 'list' && action !== 'retrieve') yield* requireViewer
  }
}

class CommentOwner {
  *authorizeRecord(action: 'retrieve' | 'update' | 'destroy', target: DeleteTarget) {
    if (action !== 'destroy') return
    const viewer = yield* requireViewer
    yield* authorize(commentPolicy, viewer, 'delete', target).pipe(
      Effect.mapError(() => new Forbidden({ errors: { comment: ['is not yours'] } })),
    )
  }
}

/** Each reader posts at most 30 comments a minute: past that, 429 with `Retry-After`. */
const CommentLimits = RateLimits({
  create: { limit: 30, window: '1 minute', key: Effect.map(requireViewer, (viewer) => `viewer:${viewer.id}`) },
})

export class Comments extends ActionSet({
  name: ['comment', 'comments'],
  repository: CommentRepository,
  serializer: toComment,
  policies: [SignedIn, CommentOwner, CommentLimits],
}) {
  /** The comments on the article at `slug`, newest first. */
  *list({ params: { slug } }: { readonly params: Params }) {
    const articles = yield* Articles
    const { id } = yield* articles.at(slug)
    return yield* this.repository.listForArticle(id, yield* viewerId).pipe(Effect.orDie)
  }

  /** Adds the viewer's comment to the article at `slug`: 201 with the comment. */
  *create({ params: { slug }, body: comment }: { readonly params: Params; readonly body: NewComment }) {
    const viewer = yield* requireViewer
    const { body } = yield* validateNewComment(comment)
    const articles = yield* Articles
    const { id } = yield* articles.at(slug)
    const at = yield* now
    const repository = this.repository
    // The author's notification is queued with the comment, in one transaction: a saved comment always has its Job
    // before the reader sees success, and a Job that cannot be queued leaves no comment.
    const { id: commentId } = yield* (yield* Db)
      .withTransaction(
        Effect.gen(function* () {
          const created = yield* repository.create({
            articleId: id,
            authorId: viewer.id,
            body,
            createdAt: at,
            updatedAt: at,
          })
          yield* dispatch(new NotifyComment({ commentId: created.id }))
          return created
        }),
      )
      .pipe(Effect.orDie)
    yield* publish(new CommentAdded({ commentId, articleId: id, authorId: viewer.id }))
    return yield* this.repository.getForArticle(id, commentId, viewer.id).pipe(Effect.orDie)
  }

  *record({ params }: { readonly params: { readonly slug: string; readonly id: number } }) {
    const articles = yield* Articles
    const article = yield* articles.at(params.slug)
    const target = yield* this.repository.get({ articleId: article.id, id: params.id }).pipe(Effect.orDie)
    if (!target) return yield* new NotFound({ resource: 'comment' })
    return target
  }

  /** Deletes the viewer's own comment `id`: 204. A non-numeric `id` fails to decode, which `wrap` answers with the JSON 404. */
  *destroy({ record }: { readonly record: DeleteTarget }) {
    // All three ids are in the filter, so a reused id or a moved comment is left alone.
    const { id, articleId, authorId } = record
    yield* this.repository.delete({ id, articleId, authorId }).pipe(Effect.orDie)
  }
}
