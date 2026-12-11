import type { UploadError } from '@sleekstack/storage'
import { Effect } from 'effect'
import { AVATAR, uploadAvatar } from '../../modules/identity/services/avatar'
import { asViewer } from '../../modules/identity/services/session'

const MESSAGES: Record<UploadError['reason'], string> = {
  'not-multipart': 'must be sent as a form',
  missing: "can't be blank",
  'too-large': `must be at most ${AVATAR.maxSize / 1024 / 1024} MB`,
  'wrong-type': 'must be a PNG, JPEG, GIF or WebP image',
}

/**
 * The settings page's profile picture upload, as the session cookie's viewer: `{ url }` of the stored file, 401 when
 * signed out, 429 past 10 an hour, else 422 with `{ errors: { image } }`. Same-origin only, as every
 * cookie-authenticated write.
 */
export const POST = () =>
  asViewer(uploadAvatar).pipe(
    Effect.map((answer) => Response.json(answer)),
    Effect.catchTags({
      Unauthorized: () => Effect.succeed(Response.json({ errors: { token: ['is missing'] } }, { status: 401 })),
      UploadError: (e) => Effect.succeed(Response.json({ errors: { image: [MESSAGES[e.reason]] } }, { status: 422 })),
      TooManyRequests: (e) =>
        Effect.succeed(
          Response.json(
            { errors: { image: ['too many uploads: try again later'] } },
            { status: 429, headers: { 'retry-after': String(e.retryAfter) } },
          ),
        ),
    }),
  )
