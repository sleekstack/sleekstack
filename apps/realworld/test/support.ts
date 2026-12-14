// The test app the server tests share: the app's services over fakes, built afresh for every `run` (a new in-memory
// database each time) with the test clock at 0. The queue has no worker (`runPending` runs it), mail goes to
// `SentMail`, files to memory, and tokens are signed with a fixed secret.
import { AuthSecret } from '@sleekstack/auth'
import { memoryCache } from '@sleekstack/cache'
import { eventsLayer } from '@sleekstack/events'
import { jobsLayer } from '@sleekstack/jobs'
import { memoryMailer } from '@sleekstack/mail'
import { notificationsLayer } from '@sleekstack/notifications'
import { memoryRealtime } from '@sleekstack/realtime'
import { memoryStorage } from '@sleekstack/storage'
import { testRunner } from '@sleekstack/testing'
import { Effect, Layer, Redacted } from 'effect'
import { Articles } from '../modules/articles/services/articles'
import digest from '../modules/articles/services/digest.layer'
import pruneTags from '../modules/articles/services/prune-tags.layer'
import notifyComment from '../modules/comments/services/notify-comment.layer'
import { userFactory } from '../modules/identity/services/factories'
import { ViewerLive } from '../modules/identity/services/identity'
import notifyFollowed from '../modules/identity/services/notify-followed.layer'
import recovery from '../modules/identity/services/recovery.layer'
import welcome from '../modules/identity/services/welcome.layer'
import { DbLive } from '../modules/shared/services/db'

/** The test app over the database at `url`: `:memory:` (SQLite, the default) or a `postgres://` URL. */
export const testAppOn = (url: string) =>
  Layer.mergeAll(Articles.Default, pruneTags, welcome, recovery, digest, notifyFollowed, notifyComment).pipe(
    Layer.provideMerge(notificationsLayer),
    Layer.provideMerge(
      Layer.mergeAll(
        memoryCache,
        eventsLayer,
        jobsLayer({ worker: false }),
        memoryMailer({ from: 'Conduit <no-reply@conduit.test>' }),
        memoryRealtime,
        memoryStorage(),
        Layer.succeed(AuthSecret, Redacted.make('s')),
      ),
    ),
    Layer.provideMerge(DbLive(url)),
  )

export const testApp = testAppOn(':memory:')

export const coverAuthors = Effect.gen(function* () {
  const author = yield* userFactory.create({ username: 'writer' })
  const other = yield* userFactory.create({ username: 'reader' })
  return { author: actingAs(author.token), other: actingAs(other.token), visitor: actingAs(undefined) }
})

/** Runs `effect` in a fresh test app. */
export const run = testRunner(testApp)

/** `effect` as the user presenting `token`; anonymous when undefined. */
export const actingAs =
  (token: string | undefined) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provide(effect, ViewerLive(token))
