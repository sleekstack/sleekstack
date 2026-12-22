import { dispatch } from '@sleekstack/jobs'
import { send } from '@sleekstack/mail'
import { Clock, Schema } from 'effect'
import { FollowRepository } from '../../identity/services/follow-repository'
import { UserRepository } from '../../identity/services/user-repository'
import { conduitConfig } from '../../shared/services/config'
import { ArticleRepository } from './article-repository'

const WEEK = 7 * 24 * 60 * 60 * 1000

/** Queues one `SendDigest` per eligible reader: scheduled weekly. */
export class SendDigests extends Schema.TaggedClass<SendDigests>()('SendDigests', {}) {}

/** Mails user `userId` the articles their followed authors published since `since` (epoch milliseconds). */
export class SendDigest extends Schema.TaggedClass<SendDigest>()('SendDigest', {
  userId: Schema.Number,
  since: Schema.Number,
}) {}

/** Fans the digest out, one job per reader, so one failing mail retries alone. */
export function* sendDigests() {
  const since = (yield* Clock.currentTimeMillis) - WEEK
  const readers = yield* (yield* FollowRepository).digestReaders()
  for (const { id } of readers) yield* dispatch(new SendDigest({ userId: id, since }), { unique: true })
}

interface Row {
  readonly slug: string
  readonly title: string
  readonly author: string
}

const Digest = (props: { readonly articles: ReadonlyArray<Row>; readonly url: string }) => (
  <div>
    <h1>This week on Conduit</h1>
    <ul>
      {props.articles.map((a) => (
        <li key={a.slug}>
          <a href={`${props.url}/article/${a.slug}`}>{a.title}</a> by {a.author}
        </li>
      ))}
    </ul>
  </div>
)

/** Mails the reader their digest; nothing when the authors they follow published nothing. */
export function* sendDigest(job: SendDigest) {
  const articles = yield* (yield* ArticleRepository).digest(job.userId, new Date(job.since).toISOString())
  if (!articles.length) return
  const url = yield* conduitConfig.url
  // A queued Job can outlive an opt-out. Make the send decision with the current email and preference.
  const email = yield* (yield* UserRepository).digestEmail(job.userId)
  if (email === undefined) return
  yield* send({ to: email, subject: 'Your week on Conduit', body: <Digest articles={articles} url={url} /> })
}
