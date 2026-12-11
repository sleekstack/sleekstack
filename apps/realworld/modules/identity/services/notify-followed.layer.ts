import { listen } from '@sleekstack/events'
import { dispatch, handle } from '@sleekstack/jobs'
import { Layer } from 'effect'
import { UserFollowed } from '..'
import { NotifyFollowed, notifyFollowed } from './notify-followed'

/** A follow queues the followed user's notification. */
export default Layer.mergeAll(
  listen(UserFollowed, (e) => dispatch(new NotifyFollowed({ followerId: e.followerId, followedId: e.followedId }))),
  handle(NotifyFollowed, notifyFollowed),
)
