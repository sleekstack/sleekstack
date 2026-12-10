/** @jsxImportSource @sleekstack/ui */
import { dispatch } from '@sleekstack/jobs'
import { send } from '@sleekstack/mail'
import { Clock, Effect, Schema } from 'effect'
import { conduitConfig } from '../../shared/services/config'
import { Db } from '../../shared/services/db'

const WEEK = 7 * 24 * 60 * 60 * 1000

/** Queues one `SendDigest` per user who follows anyone: scheduled weekly. */
export class SendDigests extends Schema.TaggedClass<SendDigests>()('SendDigests', {}) {}

/** Mails user `userId` the articles their followed authors published since `since` (epoch milliseconds). */
export class SendDigest extends Schema.TaggedClass<SendDigest>()('SendDigest', {
  userId: Schema.Number,
  since: Schema.Number,
}) {}

/** Fans the digest out, one job per reader, so one failing mail retries alone. */
export const sendDigests = () =>
  Effect.gen(function* () {
    const sql = yield* Db
    const since = (yield* Clock.currentTimeMillis) - WEEK
    const readers = yield* sql<{ id: number }>`SELECT DISTINCT follower_id AS id FROM follows`
    for (const { id } of readers) yield* dispatch(new SendDigest({ userId: id, since }), { unique: true })
  })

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
export const sendDigest = (job: SendDigest) =>
  Effect.gen(function* () {
    const sql = yield* Db
    const [reader] = yield* sql<{ email: string }>`SELECT email FROM users WHERE id = ${job.userId}`
    const articles = yield* sql<Row>`
      SELECT a.slug, a.title, u.username AS author FROM articles a JOIN users u ON u.id = a.author_id
      WHERE a.created_at >= ${new Date(job.since).toISOString()}
        AND a.author_id IN (SELECT followed_id FROM follows WHERE follower_id = ${job.userId})
      ORDER BY a.created_at DESC LIMIT 20`
    if (!reader || !articles.length) return
    const url = yield* conduitConfig.url
    yield* send({ to: reader.email, subject: 'Your week on Conduit', body: <Digest articles={articles} url={url} /> })
  })
