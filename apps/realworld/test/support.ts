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
import { memoryStorage, type Storage } from '@sleekstack/storage'
import { fakeS3Storage } from '@sleekstack/storage/s3-fake'
import { testRunner } from '@sleekstack/testing'
import { accessors } from '@sleekstack/start'
import type { Upload } from '@sleekstack/storage'
import { Effect, Layer, Redacted } from 'effect'
import articleAdapter from '../modules/articles/services/article-adapter.layer'
import articleRepository from '../modules/articles/services/article-repository.layer'
import articleTagRepository from '../modules/articles/services/article-tag-repository.layer'
import favoriteRepository from '../modules/articles/services/favorite-repository.layer'
import tagRepository from '../modules/articles/services/tag-repository.layer'
import coverRepository from '../modules/articles/services/cover-repository.layer'
import { Covers } from '../modules/articles/services/covers'
import { Articles } from '../modules/articles/services/articles'
import digest from '../modules/articles/services/digest.layer'
import draftRepository from '../modules/articles/services/draft-repository.layer'
import pruneTags from '../modules/articles/services/prune-tags.layer'
import commentRepository from '../modules/comments/services/comment-repository.layer'
import notifyComment from '../modules/comments/services/notify-comment.layer'
import { userFactory } from '../modules/identity/services/factories'
import { Identity, ViewerLive } from '../modules/identity/services/identity'
import { Recovery } from '../modules/identity/services/recovery'
import { Drafts } from '../modules/articles/services/drafts'
import type { UpdateUser, User } from '../modules/identity'
import notifyFollowed from '../modules/identity/services/notify-followed.layer'
import recoveryJobs from '../modules/identity/services/recovery.layer'
import followRepository from '../modules/identity/services/follow-repository.layer'
import userRepository from '../modules/identity/services/user-repository.layer'
import welcome from '../modules/identity/services/welcome.layer'
import { DbLive } from '../modules/shared/services/db'

/**
 * The test app over the database at `url`: `:memory:` (SQLite, the default) or a `postgres://` URL, with its files in
 * `storage`.
 */
export const testAppOn = (url: string, storage: Layer.Layer<Storage> = memoryStorage()) =>
  Layer.mergeAll(articleAdapter, pruneTags, welcome, recoveryJobs, digest, notifyFollowed, notifyComment).pipe(
    Layer.provideMerge(Layer.mergeAll(Articles.Default, Identity.Default, Drafts.Default)),
    Layer.provideMerge(Covers.Default),
    Layer.provideMerge(notificationsLayer),
    Layer.provideMerge(
      Layer.mergeAll(
        memoryCache,
        eventsLayer,
        jobsLayer({ worker: false }),
        memoryMailer({ from: 'Conduit <no-reply@conduit.test>' }),
        memoryRealtime,
        storage,
        Layer.succeed(AuthSecret, Redacted.make('s')),
      ),
    ),
    Layer.provideMerge(
      Layer.mergeAll(
        articleRepository,
        articleTagRepository,
        favoriteRepository,
        tagRepository,
        coverRepository,
        draftRepository,
        commentRepository,
        userRepository,
        followRepository,
      ),
    ),
    Layer.provideMerge(DbLive(url)),
  )

export const testApp = testAppOn(':memory:')

export function* coverAuthors() {
  const author = yield* userFactory.create({ username: 'writer' })
  const other = yield* userFactory.create({ username: 'reader' })
  return { author: actingAs(author.token), other: actingAs(other.token), visitor: actingAs(undefined) }
}

/** Runs `effect` in a fresh test app. */
export const run = testRunner(testApp)

/** `run`, and the same with the files in a fake S3 bucket, for the tests every Storage driver must pass. */
export const storageRuns = { memory: run, s3: testRunner(testAppOn(':memory:', fakeS3Storage())) }

/** `effect` as the user presenting `token`; anonymous when undefined. */
export const actingAs =
  (token: string | undefined) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provide(effect, ViewerLive(token))

/** The services' operations as Effects that ask for the service, for tests. */
export const identity = accessors(Identity)
export const recovery = accessors(Recovery)
export const drafts = accessors(Drafts)

/** `Identity.updateUser`, keeping the requirements of its `refresh`, which `accessors` cannot. */
export const updateUser = <R = never>(
  fields: UpdateUser,
  file?: Upload,
  refresh?: (user: User) => Effect.Effect<void, never, R>,
) =>
  Effect.gen(function* () {
    return yield* (yield* Identity).updateUser(fields, file, refresh)
  })
