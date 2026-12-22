import { Request } from '@sleekstack/start'
import { rateLimit } from '@sleekstack/cache'
import { readMultipart, readUpload, type Upload, Storage } from '@sleekstack/storage'
import { Effect } from 'effect'
import { requireViewer } from './identity'

export const AVATAR = {
  field: 'image',
  maxSize: 1024 * 1024,
  bodyLimit: 1024 * 1024 + 65536,
  types: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
}

export const admitAvatar = Effect.gen(function* () {
  const viewer = yield* requireViewer
  yield* rateLimit({ key: `avatar:${viewer.id}`, limit: 10, window: '1 hour' })
})

export const readSettings = (request: globalThis.Request) =>
  Effect.andThen(requireViewer, readMultipart(request, { ...AVATAR, required: false, admit: admitAvatar }))

export const removeAvatar = (key: string) =>
  Storage.use((storage) =>
    Effect.suspend(() => storage.delete(key)).pipe(
      Effect.catchCause((cause) => Effect.fail(cause)),
      Effect.retry({ times: 2 }),
      Effect.catch(() => Effect.logError('Could not remove a retired avatar')),
    ),
  )

/** Until commit succeeds this attempt owns the key, even if put fails after writing bytes. */
export const withAvatar = <A, E, R, R2 = never>(
  id: number,
  file: Upload,
  commit: (url: string) => Effect.Effect<A, E, R>,
  afterCommit: (result: A) => Effect.Effect<void, never, R2> = () => Effect.void,
) =>
  Effect.gen(function* () {
    const storage = yield* Storage
    const key = `avatars/${id}-${crypto.randomUUID()}.${file.extension}`
    return yield* Effect.uninterruptibleMask((restore) =>
      restore(Effect.orDie(storage.put(key, file.data))).pipe(
        Effect.flatMap(() => commit(storage.url(key))),
        Effect.onError(() => removeAvatar(key)),
        // After the commit the profile owns the new key, even if Session refresh fails.
        Effect.tap(afterCommit),
      ),
    )
  })

export const uploadAvatar = Effect.gen(function* () {
  const viewer = yield* requireViewer
  const file = yield* readUpload(yield* Request, { ...AVATAR, admit: admitAvatar })
  return yield* withAvatar(viewer.id, file, (url) => Effect.succeed({ url }))
})
