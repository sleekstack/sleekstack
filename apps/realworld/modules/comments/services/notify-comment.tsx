import { notify } from '@sleekstack/notifications'
import { Schema } from 'effect'
import { conduitConfig } from '../../shared/services/config'
import { CommentRepository } from './comment-repository'

/** Tells an article's author about comment `commentId` on it, unless they wrote it. */
export class NotifyComment extends Schema.TaggedClass<NotifyComment>()('NotifyComment', {
  commentId: Schema.Number,
}) {}

/**
 * "X commented on your article", in the inbox and by mail, once: the Job is retried after a crash, and the key keeps a
 * retry from adding a second entry or mail.
 */
export function* notifyComment(job: NotifyComment) {
  const comments = yield* CommentRepository
  const notice = yield* comments.notificationFor(job.commentId)
  if (!notice) return
  const { commenter, recipientId, email, slug, title } = notice
  const path = `/article/${encodeURIComponent(slug)}`
  const text = `${commenter} commented on "${title}"`
  const url = yield* conduitConfig.url
  yield* notify(
    recipientId,
    { kind: 'comment', text, url: path },
    {
      key: `comment:${job.commentId}`,
      mail: {
        to: email,
        subject: text,
        body: (
          <p>
            {commenter} commented on <a href={url + path}>{title}</a>.
          </p>
        ),
      },
    },
  )
}
