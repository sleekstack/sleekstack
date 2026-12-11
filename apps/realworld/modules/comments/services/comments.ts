import { publish } from '@sleekstack/events'
import { authorize } from '@sleekstack/auth'
import { Effect } from 'effect'
import { Forbidden, NotFound, requireFields } from '../../../errors'
import { type Comment, CommentAdded, type NewComment } from '..'
import { Articles, now, viewerId } from '../../articles/services/articles'
import { Db } from '../../shared/services/db'
import { requireViewer } from '../../identity/services/identity'
import { commentPolicy } from './policy'

interface Row {
  readonly id: number
  readonly body: string
  readonly created_at: string
  readonly updated_at: string
  readonly username: string
  readonly bio: string | null
  readonly image: string | null
  readonly following: number | boolean
}

// Every comment read, with the `viewer`-relative `following` flag on its author.
const select = (sql: Db, viewer: number | null) => sql`
SELECT c.*, u.username, u.bio, u.image,
  EXISTS (SELECT 1 FROM follows w WHERE w.followed_id = c.author_id AND w.follower_id = ${viewer}) AS following
FROM comments c JOIN users u ON u.id = c.author_id`

const toComment = (row: Row): Comment => ({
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
    const rows = yield* sql<Row>`
      ${select(sql, yield* viewerId)} WHERE c.article_id = ${id} ORDER BY c.created_at DESC, c.id DESC`.pipe(
      Effect.orDie,
    )
    return rows.map(toComment)
  })

/** Adds the signed-in viewer's comment to the article at `slug`. */
export const addComment = (slug: string, input: NewComment) =>
  Effect.gen(function* () {
    const viewer = yield* requireViewer
    yield* requireFields({ body: input.body })
    const articles = yield* Articles
    const { id } = yield* articles.at(slug)
    const sql = yield* Db
    const at = yield* now
    const [inserted] = yield* sql<{ id: number }>`INSERT INTO comments ${sql.insert({
      article_id: id,
      author_id: viewer.id,
      body: input.body,
      created_at: at,
      updated_at: at,
    })} RETURNING id`.pipe(Effect.orDie)
    yield* publish(new CommentAdded({ commentId: inserted!.id, articleId: id, authorId: viewer.id }))
    const [row] = yield* sql<Row>`${select(sql, viewer.id)} WHERE c.id = ${inserted!.id}`.pipe(Effect.orDie)
    return toComment(row!)
  })

/** Deletes the viewer's own comment `commentId` on the article at `slug`. */
export const deleteComment = (slug: string, commentId: number) =>
  Effect.gen(function* () {
    const viewer = yield* requireViewer
    const articles = yield* Articles
    const article = yield* articles.at(slug)
    const sql = yield* Db
    const [row] = yield* sql<{ author_id: number }>`
      SELECT author_id FROM comments WHERE id = ${commentId} AND article_id = ${article.id}`.pipe(Effect.orDie)
    if (!row) return yield* new NotFound({ resource: 'comment' })
    yield* Effect.mapError(
      authorize(commentPolicy, viewer, 'delete', row),
      () => new Forbidden({ errors: { comment: ['is not yours'] } }),
    )
    yield* sql`DELETE FROM comments WHERE id = ${commentId}`.pipe(Effect.orDie)
  })
