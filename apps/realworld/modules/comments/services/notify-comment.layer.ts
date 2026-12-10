import { listen } from '@sleekstack/events'
import { dispatch, handle } from '@sleekstack/jobs'
import { Layer } from 'effect'
import { CommentAdded } from '..'
import { NotifyComment, notifyComment } from './notify-comment'

/** A comment queues its article author's notification. */
export default Layer.mergeAll(
  listen(CommentAdded, (e) => dispatch(new NotifyComment({ commentId: e.commentId }))),
  handle(NotifyComment, notifyComment),
)
