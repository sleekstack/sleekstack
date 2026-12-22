import type { AuthSecret } from '@sleekstack/auth'
import type { Cache } from '@sleekstack/cache'
import { Controller, type Cookies, type Gen, type Request } from '@sleekstack/start'
import type { Storage, UploadError } from '@sleekstack/storage'
import { Effect } from 'effect'
import { AVATAR, uploadAvatar } from '../../modules/identity/services/avatar'
import { asViewer } from '../../modules/identity/services/session'
import type { UserRepository } from '../../modules/identity/services/user-repository'

const MESSAGES: Record<UploadError['reason'], string> = {
  'not-multipart': 'must be sent as a form',
  missing: "can't be blank",
  empty: 'must not be empty',
  duplicate: 'send only one picture',
  malformed: 'send only the image field',
  'body-limit': 'request is too large',
  'file-limit': `must be at most ${AVATAR.maxSize / 1024 / 1024} MB`,
  'wrong-type': 'must be a PNG, JPEG, GIF or WebP image',
}

export default class extends Controller() {
  /** Accept a picture without changing the viewer's profile. */
  *POST(): Gen<Response, never, AuthSecret | Cache | Cookies | Request | Storage | UserRepository> {
    return yield* asViewer(uploadAvatar).pipe(
      Effect.map((answer) => Response.json(answer)),
      Effect.catchTags({
        Unauthorized: () => Effect.succeed(Response.json({ errors: { token: ['is missing'] } }, { status: 401 })),
        UploadError: (e) =>
          Effect.succeed(
            Response.json(
              { reason: e.reason, errors: { image: [MESSAGES[e.reason]] } },
              { status: e.reason === 'body-limit' ? 413 : 422 },
            ),
          ),
        TooManyRequests: (e) =>
          Effect.succeed(
            Response.json(
              { errors: { image: ['too many uploads: try again later'] } },
              { status: 429, headers: { 'retry-after': String(e.retryAfter) } },
            ),
          ),
      }),
    )
  }
}
