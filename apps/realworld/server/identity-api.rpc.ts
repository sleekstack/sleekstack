import type { Events } from '@sleekstack/events'
import type { Jobs } from '@sleekstack/jobs'
import type { AuthSecret } from '@sleekstack/auth'
import type { Cache, TooManyRequests } from '@sleekstack/cache'
import type { Storage } from '@sleekstack/storage'
import { CheckedUpload, Cookies, type Request, type RpcWrap } from '@sleekstack/start'
import { Effect, type Schema } from 'effect'
import type { Forbidden, NotFound, Unauthorized, ValidationError } from '../errors'
import type { Account, LoginUser, NewUser, Profile, UpdateUser, Viewer } from '../modules/identity'
import type { Db } from '../modules/shared/services/db'
import {
  currentUser,
  follow as followUser,
  login as loginUser,
  profile as profileOf,
  register as registerUser,
  revokeSessions,
  unfollow as unfollowUser,
  updateUser,
} from '../modules/identity/services/identity'
import {
  requestPasswordReset as requestReset,
  resetPassword as resetUserPassword,
  verifyEmail as verifyUserEmail,
} from '../modules/identity/services/recovery'
import { Avatars } from '../modules/identity/services/avatars.layer'
import { asViewer, conduitSession, signIn } from '../modules/identity/services/session'

/**
 * Every method runs as the session cookie's viewer; register and login set the session cookie, logout clears it. A
 * stale session cookie reads as anonymous.
 */
export const wrap: RpcWrap = asViewer

export const avatarResizeEnabled = (): Effect.Effect<boolean, never, Avatars> =>
  Effect.map(Avatars, ({ policy }) => policy.enabled)

/** Registers a user and signs them in on this browser. */
export const register = (
  input: Schema.Schema.Type<typeof NewUser>,
): Effect.Effect<
  Schema.Schema.Type<typeof Account>,
  ValidationError | TooManyRequests,
  Db | AuthSecret | Cache | Events | Cookies | Request
> => Effect.flatMap(registerUser(input), signIn)

/** Signs a user in on this browser; an unknown email and a wrong password fail alike. */
export const login = (
  input: Schema.Schema.Type<typeof LoginUser>,
): Effect.Effect<
  Schema.Schema.Type<typeof Account>,
  ValidationError | Forbidden | TooManyRequests,
  Db | AuthSecret | Cache | Cookies | Request
> => Effect.flatMap(loginUser(input), signIn)

/** Signs out: every session of the viewer ends (their tokens stop working) and this browser's cookie is cleared. */
export const logout = (): Effect.Effect<void, never, Cookies | Db | Viewer> =>
  Effect.andThen(revokeSessions, conduitSession.end)

/** The signed-in user. */
export const current = (): Effect.Effect<Schema.Schema.Type<typeof Account>, Unauthorized, Db | AuthSecret | Viewer> =>
  currentUser

/** Updates the signed-in user's given fields; after a new password, this browser keeps its session with the new token. */
export const update = (
  input: Schema.Schema.Type<typeof UpdateUser>,
): Effect.Effect<
  Schema.Schema.Type<typeof Account>,
  ValidationError | Unauthorized,
  Db | AuthSecret | Viewer | Cookies | Request | Storage
> => updateUser(input, undefined, (account) => conduitSession.start(account.token))

export const settings = (input: {
  readonly username: string
  readonly email: string
  readonly password: string
  readonly bio: string
  readonly imageUrl?: string
}): Effect.Effect<
  Schema.Schema.Type<typeof Account>,
  ValidationError | Unauthorized,
  Db | AuthSecret | Viewer | Cookies | Request | Storage
> =>
  Effect.gen(function* () {
    const file = yield* CheckedUpload
    const current = yield* currentUser
    const image = input.imageUrl?.trim() || null
    return yield* updateUser(
      {
        username: input.username,
        email: input.email,
        password: input.password,
        bio: input.bio.trim() ? input.bio : null,
        ...(input.imageUrl !== undefined && image !== current.image && { image }),
      },
      file,
      (account) => conduitSession.start(account.token),
    )
  })

/** `username`'s profile as the viewer sees it. */
export const profile = (input: {
  readonly username: string
}): Effect.Effect<Schema.Schema.Type<typeof Profile>, Unauthorized | NotFound, Db | AuthSecret | Viewer> =>
  profileOf(input.username)

/** Follows `username`. */
export const follow = (input: {
  readonly username: string
}): Effect.Effect<
  Schema.Schema.Type<typeof Profile>,
  ValidationError | Unauthorized | NotFound,
  Db | AuthSecret | Events | Viewer
> => followUser(input.username)

/** Unfollows `username`. */
export const unfollow = (input: {
  readonly username: string
}): Effect.Effect<Schema.Schema.Type<typeof Profile>, Unauthorized | NotFound, Db | AuthSecret | Viewer> =>
  unfollowUser(input.username)

/** Mails a link to reset the password of the account that uses `email`, if one does: the answer is the same either way. */
export const requestPasswordReset = (input: {
  readonly email: string
}): Effect.Effect<void, TooManyRequests, Db | Cache | Jobs> => requestReset(input.email)

/** Sets a new password with the link's token; the link is spent. */
export const resetPassword = (input: {
  readonly token: string
  readonly password: string
}): Effect.Effect<void, ValidationError, Db | AuthSecret> => resetUserPassword(input)

/** Confirms the email the link was sent to; the link is spent. */
export const verifyEmail = (input: { readonly token: string }): Effect.Effect<void, ValidationError, Db | AuthSecret> =>
  verifyUserEmail(input)
