/** @jsxImportSource @sleekstack/ui */
import { notify } from '@sleekstack/notifications'
import { Effect, Schema } from 'effect'
import { conduitConfig } from '../../shared/services/config'
import { Db } from '../../shared/services/db'

/** Tells an article's author about comment `commentId` on it, unless they wrote it. */
export class NotifyComment extends Schema.TaggedClass<NotifyComment>()('NotifyComment', {
  commentId: Schema.Number,
}) {}

/** "X commented on your article", in the inbox and by mail. */
export const notifyComment = (job: NotifyComment) =>
  Effect.gen(function* () {
    const sql = yield* Db
    const [row] = yield* sql<{ commenter: string; author_id: number; email: string; slug: string; title: string }>`
      SELECT cu.username AS commenter, a.author_id, au.email, a.slug, a.title
      FROM comments c JOIN articles a ON a.id = c.article_id
      JOIN users cu ON cu.id = c.author_id JOIN users au ON au.id = a.author_id
      WHERE c.id = ${job.commentId} AND c.author_id <> a.author_id`
    if (!row) return
    const path = `/article/${encodeURIComponent(row.slug)}`
    const text = `${row.commenter} commented on "${row.title}"`
    const url = yield* conduitConfig.url
    yield* notify(
      row.author_id,
      { kind: 'comment', text, url: path },
      {
        mail: {
          to: row.email,
          subject: text,
          body: (
            <p>
              {row.commenter} commented on <a href={url + path}>{row.title}</a>.
            </p>
          ),
        },
      },
    )
  })
