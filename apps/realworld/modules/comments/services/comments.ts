import { publish } from '@sleekstack/events'
import { authorize } from '@sleekstack/auth'
import { Effect } from 'effect'
import { Forbidden, NotFound } from '../../../errors'
import { type Comment, CommentAdded, type NewComment, validateNewComment } from '..'
import { Articles, now, viewerId } from '../../articles/services/articles'
import { Db } from '../../shared/services/db'
import { requireViewer } from '../../identity/services/identity'
import { type CommentRow, deleteCommentRow, insertComment, selectCommentOwner, selectComments } from './comment-queries'
import { commentPolicy } from './policy'

const toComment = (row: CommentRow): Comment => ({
  id: row.id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  body: row.body,
  author: { username: row.username, bio: row.bio, image: row.image, following: Boolean(row.following) },
})

/** The comments on the article at `slug`, newest first. */
export const listComments = (slug: string) =>
  Effect.gen(function* () {
    const articles = yield* Articles
    const { id } = yield* articles.at(slug)
    const sql = yield* Db
    const rows = yield* selectComments(sql, yield* viewerId, id).pipe(Effect.orDie)
    return rows.map(toComment)
  })

/** Adds the signed-in viewer's comment to the article at `slug`. */
export const addComment = (slug: string, fields: NewComment) =>
  Effect.gen(function* () {
    const viewer = yield* requireViewer
    const input = yield* validateNewComment(fields)
    const articles = yield* Articles
    const { id } = yield* articles.at(slug)
    const sql = yield* Db
    const at = yield* now
    const [inserted] = yield* insertComment(sql, {
      article_id: id,
      author_id: viewer.id,
      body: input.body,
      created_at: at,
      updated_at: at,
    }).pipe(Effect.orDie)
    yield* publish(new CommentAdded({ commentId: inserted!.id, articleId: id, authorId: viewer.id }))
    const [row] = yield* selectComments(sql, viewer.id, id, inserted!.id).pipe(Effect.orDie)
    return toComment(row!)
  })

/** Deletes the viewer's own comment `commentId` on the article at `slug`. */
export const deleteComment = (slug: string, commentId: number) =>
  Effect.gen(function* () {
    const viewer = yield* requireViewer
    const articles = yield* Articles
    const article = yield* articles.at(slug)
    const sql = yield* Db
    const [row] = yield* selectCommentOwner(sql, article.id, commentId).pipe(Effect.orDie)
    if (!row) return yield* new NotFound({ resource: 'comment' })
    yield* Effect.mapError(
      authorize(commentPolicy, viewer, 'delete', row),
      () => new Forbidden({ errors: { comment: ['is not yours'] } }),
    )
    yield* deleteCommentRow(sql, row).pipe(Effect.orDie)
  })
