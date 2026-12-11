/** @jsxImportSource @sleekstack/ui */
import { notify } from '@sleekstack/notifications'
import { Effect, Schema } from 'effect'
import { conduitConfig } from '../../shared/services/config'
import { Db } from '../../shared/services/db'

/** Tells user `followedId` that `followerId` follows them now: queued, so a slow mail never slows the follow. */
export class NotifyFollowed extends Schema.TaggedClass<NotifyFollowed>()('NotifyFollowed', {
  followerId: Schema.Number,
  followedId: Schema.Number,
}) {}

/** "X followed you", in the inbox and by mail. */
export const notifyFollowed = (job: NotifyFollowed) =>
  Effect.gen(function* () {
    const sql = yield* Db
    const [follower] = yield* sql<{ username: string }>`SELECT username FROM users WHERE id = ${job.followerId}`
    const [followed] = yield* sql<{ email: string }>`SELECT email FROM users WHERE id = ${job.followedId}`
    if (!follower || !followed) return
    const path = `/profile/${encodeURIComponent(follower.username)}`
    const text = `${follower.username} followed you`
    const url = yield* conduitConfig.url
    yield* notify(
      job.followedId,
      { kind: 'followed', text, url: path },
      {
        mail: {
          to: followed.email,
          subject: text,
          body: (
            <p>
              <a href={url + path}>{follower.username}</a> followed you on Conduit.
            </p>
          ),
        },
      },
    )
  })
