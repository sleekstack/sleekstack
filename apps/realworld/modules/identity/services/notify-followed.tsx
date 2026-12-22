import { notify } from '@sleekstack/notifications'
import { Schema } from 'effect'
import { conduitConfig } from '../../shared/services/config'
import { UserRepository } from './user-repository'

/** Tells user `followedId` that `followerId` follows them now: queued, so a slow mail never slows the follow. */
export class NotifyFollowed extends Schema.TaggedClass<NotifyFollowed>()('NotifyFollowed', {
  followerId: Schema.Number,
  followedId: Schema.Number,
}) {}

/** "X followed you", in the inbox and by mail. */
export function* notifyFollowed(job: NotifyFollowed) {
  const users = yield* UserRepository
  const username = yield* users.username(job.followerId)
  const email = yield* users.email(job.followedId)
  if (username === undefined || email === undefined) return
  const path = `/profile/${encodeURIComponent(username)}`
  const text = `${username} followed you`
  const url = yield* conduitConfig.url
  yield* notify(
    job.followedId,
    { kind: 'followed', text, url: path },
    {
      mail: {
        to: email,
        subject: text,
        body: (
          <p>
            <a href={url + path}>{username}</a> followed you on Conduit.
          </p>
        ),
      },
    },
  )
}
