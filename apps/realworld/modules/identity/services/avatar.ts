import { Request } from '@sleekstack/start'
import { readUpload, Storage } from '@sleekstack/storage'
import { Effect } from 'effect'
import { requireViewer } from './identity'

/** A profile picture: a PNG, JPEG, GIF or WebP image of at most 1 MB, in the form's `image` field. */
export const AVATAR = {
  field: 'image',
  maxSize: 1024 * 1024,
  types: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
}

/**
 * Stores the profile picture the signed-in viewer uploaded in this request: its URL, which the settings form then saves
 * as the viewer's `image`. Each upload gets a new key, so a cached old picture is never served for it.
 */
export const uploadAvatar = Effect.gen(function* () {
  const viewer = yield* requireViewer
  const upload = yield* readUpload(yield* Request, AVATAR)
  const storage = yield* Storage
  const key = `avatars/${viewer.id}-${crypto.randomUUID()}.${upload.extension}`
  yield* Effect.orDie(storage.put(key, upload.data))
  return { url: storage.url(key) }
})
