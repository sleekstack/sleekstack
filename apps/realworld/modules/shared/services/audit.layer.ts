import { listen } from '@sleekstack/events'
import { Effect, Layer } from 'effect'
import { ArticlePublished } from '../../articles'
import { UserFollowed, UserRegistered } from '../../identity'

/** The audit log: one `Info` line per registration, publication and follow. */
export default Layer.mergeAll(
  listen(UserRegistered, (e) => Effect.logInfo(`user ${e.userId} registered as ${e.username}`)),
  listen(ArticlePublished, (e) => Effect.logInfo(`user ${e.authorId} published article ${e.articleId} at ${e.slug}`)),
  listen(UserFollowed, (e) => Effect.logInfo(`user ${e.followerId} followed user ${e.followedId}`)),
)
