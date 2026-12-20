import type { Events } from '@sleekstack/events'
import type { Jobs } from '@sleekstack/jobs'
import type { AuthSecret } from '@sleekstack/auth'
import type { Cache, TooManyRequests } from '@sleekstack/cache'
import type { Storage } from '@sleekstack/storage'
import { CheckedUpload, type Cookies, type Request, type RpcOptions, type Gen } from '@sleekstack/start'
import { Effect } from 'effect'
import { type Forbidden, type NotFound, type Unauthorized, ValidationError } from '../errors'
import type { Account, LoginUser, NewUser, Profile, UpdateUser, Viewer } from '../modules/identity'
import { Identity, registrationFeedback } from '../modules/identity/services/identity'
import { Recovery } from '../modules/identity/services/recovery'
import { Avatars } from '../modules/identity/services/avatars.layer'
import { AVATAR, readSettings } from '../modules/identity/services/avatar'
import { conduitSession, signIn } from '../modules/identity/services/session'

/** Settings takes the avatar as a multipart form; both forms return their Form feedback with JavaScript off. */
export const options: RpcOptions = {
  settings: {
    multipart: { field: AVATAR.field, read: readSettings },
    formFeedback: { path: '/settings', next: '/', project: registrationFeedback },
  },
  register: { formFeedback: { path: '/register', next: '/', project: registrationFeedback } },
}

export const avatarResizeEnabled = (): Effect.Effect<boolean, never, Avatars> =>
  Effect.map(Avatars, ({ policy }) => policy.enabled)

/** Registers a user and signs them in on this browser. */
export function* register(
  input: NewUser,
): Gen<Account, ValidationError | TooManyRequests, Identity | AuthSecret | Cache | Events | Cookies | Request> {
  return yield* signIn(yield* (yield* Identity).register(input))
}

/** Signs a user in on this browser; an unknown email and a wrong password fail alike. */
export function* login(
  input: LoginUser,
): Gen<Account, ValidationError | Forbidden | TooManyRequests, Identity | AuthSecret | Cache | Cookies | Request> {
  return yield* signIn(yield* (yield* Identity).login(input))
}

/** Signs out: every session of the viewer ends (their tokens stop working) and this browser's cookie is cleared. */
export function* logout(): Gen<void, never, Cookies | Identity | Viewer> {
  yield* (yield* Identity).revokeSessions()
  yield* conduitSession.end
}

/** The signed-in user. */
export function* current(): Gen<Account, Unauthorized, Identity | Viewer> {
  return yield* (yield* Identity).current()
}

export function* weeklyDigest(): Gen<boolean, Unauthorized, Identity | Viewer> {
  return yield* (yield* Identity).weeklyDigest()
}

/** Updates the signed-in user's given fields; after a new password, this browser keeps its session with the new token. */
export function* update(
  input: UpdateUser,
): Gen<Account, ValidationError | Unauthorized, Identity | AuthSecret | Viewer | Cookies | Request | Storage> {
  return yield* (yield* Identity).updateUser(input, undefined, (account) => conduitSession.start(account.token))
}

export function* settings(input: {
  readonly username: string
  readonly email: string
  readonly password: string
  readonly bio: string
  readonly imageUrl?: string
  readonly weeklyDigestPresent?: '1'
  readonly weeklyDigest?: 'on'
}): Gen<Account, ValidationError | Unauthorized, Identity | AuthSecret | Viewer | Cookies | Request | Storage> {
  const identity = yield* Identity
  const file = yield* CheckedUpload
  const current = yield* identity.current()
  if (input.weeklyDigest !== undefined && input.weeklyDigestPresent === undefined)
    return yield* new ValidationError({
      errors: { weeklyDigest: ['requires the digest presence marker'] },
      reasons: { weeklyDigest: 'invalid' },
    })
  const weeklyDigest = input.weeklyDigestPresent === undefined ? undefined : input.weeklyDigest === 'on'
  const image = input.imageUrl?.trim() || null
  return yield* identity.updateUser(
    {
      username: input.username,
      email: input.email,
      password: input.password,
      bio: input.bio.trim() ? input.bio : null,
      ...(input.imageUrl !== undefined && image !== current.image && { image }),
    },
    file,
    (account) => conduitSession.start(account.token),
    weeklyDigest,
  )
}

/** `username`'s profile as the viewer sees it. */
export function* profile(input: {
  readonly username: string
}): Gen<Profile, Unauthorized | NotFound, Identity | Viewer> {
  return yield* (yield* Identity).profile(input.username)
}

/** Follows `username`. */
export function* follow(input: {
  readonly username: string
}): Gen<Profile, ValidationError | Unauthorized | NotFound, Identity | Events | Viewer> {
  return yield* (yield* Identity).follow(input.username)
}

/** Unfollows `username`. */
export function* unfollow(input: {
  readonly username: string
}): Gen<Profile, Unauthorized | NotFound, Identity | Viewer> {
  return yield* (yield* Identity).unfollow(input.username)
}

/** Mails a link to reset the password of the account that uses `email`, if one does: the answer is the same either way. */
export function* requestPasswordReset(input: {
  readonly email: string
}): Gen<void, TooManyRequests, Recovery | Cache | Jobs> {
  yield* (yield* Recovery).requestPasswordReset(input.email)
}

/** Sets a new password with the link's token; the link is spent. */
export function* resetPassword(input: {
  readonly token: string
  readonly password: string
}): Gen<void, ValidationError, Recovery | AuthSecret> {
  yield* (yield* Recovery).resetPassword(input)
}

/** Confirms the email the link was sent to; the link is spent. */
export function* verifyEmail(input: { readonly token: string }): Gen<void, ValidationError, Recovery | AuthSecret> {
  yield* (yield* Recovery).verifyEmail(input)
}
