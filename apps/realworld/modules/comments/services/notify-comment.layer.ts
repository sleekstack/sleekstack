import { handle } from '@sleekstack/jobs'
import { NotifyComment, notifyComment } from './notify-comment'

/** Runs the article author's notification `Comments` queues with each comment. */
export default handle(NotifyComment, notifyComment)
