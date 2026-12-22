import { type SqlError, transaction, unique } from '@sleekstack/db'
import { type AuthSecret, hashPassword, needsRehash, signToken, verifyPassword, verifyToken } from '@sleekstack/auth'
import { rateLimit, TooManyRequests } from '@sleekstack/cache'
import { publish } from '@sleekstack/events'
import { clientAddress, type FormFeedback, Service } from '@sleekstack/start'
import { Storage, type Upload } from '@sleekstack/storage'
import { removeAvatar, withAvatar } from './avatar'
import { Effect, Layer, Option } from 'effect'
import { Forbidden, NotFound, Unauthorized, ValidationError } from '../../../errors'
import {
  type LoginUser,
  type NewUser,
  type Profile,
  ProfileSerializer,
  type UpdateUser,
  type User,
  UserFollowed,
  UserRegistered,
  validateLoginUser,
  validateNewUser,
  validateUpdateUser,
  Viewer,
} from '..'
import { Db } from '../../shared/services/db'
import { type Account, accountWire } from '../domain/record'
import { FollowRepository } from './follow-repository'
import { type UserField, UserRepository, type UserRow } from './user-repository'

const toUser = (row: Account, token: string): User => ({ ...accountWire(row), token })

const TAKEN = ['has already been taken']

// A concurrent write can take the email or username between the check and the write; the unique index catches it.
const write = <A>(query: Effect.Effect<A, SqlError>) =>
  Effect.catchTag(unique(query), 'UniqueViolation', (taken) =>
    taken.table === 'users' && (taken.column === 'email' || taken.column === 'username')
      ? Effect.fail(new ValidationError({ errors: { [taken.column]: TAKEN }, reasons: { [taken.column]: 'taken' } }))
      : Effect.die(taken),
  )

/** A token naming the user and their session epoch: it stops working once the epoch moves on. */
const signed = (row: Pick<UserRow, 'id' | 'sessionEpoch'>): Effect.Effect<string, never, AuthSecret> =>
  signToken(`${row.id}.${row.sessionEpoch}`)

/** The user id and session epoch a token's subject names; a subject of another shape (an older token) is `undefined`. */
const subjectOf = (subject: number | string) => {
  const match = typeof subject === 'string' ? /^(\d+)\.(\d+)$/.exec(subject) : null
  return match ? { id: Number(match[1]), epoch: Number(match[2]) } : undefined
}

/**
 * At most 20 attempts at `action` a minute from one address, and 5 for one email, so a password cannot be guessed by
 * brute force: `TooManyRequests` past either. With no known address (no `X-Forwarded-For`) only the email is limited, so
 * unrelated clients never share one budget.
 */
export const throttle = (action: 'login' | 'register' | 'reset', email: string) =>
  Effect.gen(function* () {
    const address = yield* clientAddress
    if (address) yield* rateLimit({ key: `${action}:address:${address}`, limit: 20, window: '1 minute' })
    yield* rateLimit({ key: `${action}:email:${email.trim().toLowerCase()}`, limit: 5, window: '1 minute' })
  })

export const registrationFeedback = (error: unknown): FormFeedback => {
  if (error instanceof TooManyRequests) return { issues: [], reason: 'TooManyRequests' }
  if (error instanceof ValidationError && error.reasons)
    return { issues: Object.entries(error.reasons).map(([field, reason]) => ({ path: [field], reason })) }
  return { issues: [], reason: 'Failure' }
}

const WRONG_LOGIN = new Forbidden({ errors: { 'email or password': ['is invalid'] } })

/** The signed-in viewer, or `Unauthorized`. */
export const requireViewer = Effect.flatMap(Viewer, (viewer) =>
  Option.match(viewer, { onNone: () => Effect.fail(new Unauthorized()), onSome: Effect.succeed }),
)

/** A linked URL or another viewer's key never belongs to this replacement. */
const dropAvatar = (id: number, previous: string | null) =>
  Effect.flatMap(Storage, (storage) => {
    const root = storage.url('')
    return previous?.startsWith(storage.url(`avatars/${id}-`)) ? removeAvatar(previous.slice(root.length)) : Effect.void
  })

/**
 * The accounts, sessions and follows of Conduit: what a Controller, an RPC File or a Job calls. It is built over `Db`
 * and the Repositories once; `Identity.Default` is the Layer.
 */
export class Identity extends Service<Identity>()('realworld/server/Identity', {
  sql: Db,
  users: UserRepository,
  follows: FollowRepository,
}) {
  private byId(id: number) {
    return this.users.byId(id).pipe(Effect.orDie)
  }

  /** The user whose `field` is `value`, compared case-insensitively. */
  private byField(field: UserField, value: string) {
    return this.users.byField(field, value).pipe(Effect.orDie)
  }

  /** `has already been taken` for each of `fields` another user (not `self`) holds. */
  private *requireFree(fields: Pick<UpdateUser, UserField>, self?: number) {
    const errors: Record<string, ReadonlyArray<string>> = {}
    for (const field of ['email', 'username'] as const) {
      const value = fields[field]
      if (value === undefined) continue
      const row = yield* this.byField(field, value)
      if (row && row.id !== self) errors[field] = TAKEN
    }
    if (Object.keys(errors).length)
      return yield* new ValidationError({
        errors,
        reasons: Object.fromEntries(Object.keys(errors).map((k) => [k, 'taken' as const])),
      })
  }

  /**
   * Ends every session of the signed-in viewer, on every device and API client: their tokens stop working. Nothing for
   * an anonymous viewer.
   */
  *revokeSessions() {
    const viewer = yield* Viewer
    if (Option.isNone(viewer)) return
    yield* this.users.revokeSessions(viewer.value.id).pipe(Effect.orDie)
  }

  /** Registers a user and signs them in. */
  *register(fields: NewUser) {
    yield* throttle('register', fields.email ?? '')
    const input = yield* validateNewUser(fields)
    const email = input.email.trim()
    const username = input.username.trim()
    yield* this.requireFree({ email, username })
    const hash = yield* hashPassword(input.password)
    const inserted = yield* write(this.users.create({ email, username, passwordHash: hash }))
    const row = (yield* this.byId(inserted.id))!
    yield* publish(new UserRegistered({ userId: row.id, username: row.username, email: row.email }))
    return toUser(row, yield* signed(row))
  }

  /** Signs a user in; an unknown email and a wrong password fail alike. */
  *login(fields: LoginUser) {
    yield* throttle('login', fields.email ?? '')
    const input = yield* validateLoginUser(fields)
    const row = yield* this.byField('email', input.email.trim())
    // An unknown email still pays for a hash, so timing does not tell which emails exist.
    const ok = row
      ? yield* verifyPassword(input.password, row.passwordHash)
      : yield* hashPassword(input.password).pipe(Effect.as(false))
    if (!row || !ok) return yield* WRONG_LOGIN
    // A hash made with older settings is replaced now, while the password is known. Only the hash changes, and only
    // if it is still the one checked, so no session ends and a concurrent password change wins.
    if (needsRehash(row.passwordHash)) {
      const fresh = yield* hashPassword(input.password)
      yield* this.users
        .update({ id: row.id, passwordHash: row.passwordHash }, { passwordHash: fresh })
        .pipe(Effect.orDie)
    }
    return toUser(row, yield* signed(row))
  }

  private *viewerRow() {
    const viewer = yield* requireViewer
    const row = yield* this.byId(viewer.id)
    if (!row) return yield* new Unauthorized()
    return { row, token: viewer.token }
  }

  /** The signed-in user, with the token they presented. */
  *current() {
    const { row, token } = yield* this.viewerRow()
    return toUser(row, token)
  }

  *weeklyDigest() {
    const viewer = yield* requireViewer
    const enabled = yield* this.users.weeklyDigest(viewer.id).pipe(Effect.orDie)
    if (enabled === undefined) return yield* new Unauthorized()
    return enabled
  }

  /**
   * Updates the signed-in user's given fields, and stores `file` as their avatar; `refresh` runs with the saved account
   * before a replaced avatar is removed. A new password ends the other sessions and answers with a new token.
   */
  *updateUser<R = never>(
    fields: UpdateUser,
    file?: Upload,
    refresh?: (user: User) => Effect.Effect<void, never, R>,
    weeklyDigest?: boolean,
  ) {
    const { row, token } = yield* this.viewerRow()
    const input = yield* validateUpdateUser(fields)
    const email = input.email?.trim()
    const username = input.username?.trim()
    yield* this.requireFree({ email, username }, row.id)
    const hash = input.password ? yield* hashPassword(input.password) : undefined
    const commit = (image: string | null | undefined) =>
      Effect.gen({ self: this }, function* () {
        const updated = yield* write(
          this.users.updateSettings(row.id, row.sessionEpoch, {
            ...(email && { email }),
            ...(username && { username }),
            ...(hash && { passwordHash: hash }),
            ...(input.bio !== undefined && { bio: input.bio }),
            ...(image !== undefined && { image }),
            ...(weeklyDigest !== undefined && { weeklyDigest }),
          }),
        )
        if (!updated) return yield* new Unauthorized()
        const next = updated.row
        return { account: toUser(next, hash ? yield* signed(next) : token), previous: updated.previousImage }
      }).pipe(transaction(this.sql))
    const finish = ({ account, previous }: { account: User; previous: string | null }) =>
      Effect.gen(function* () {
        if (refresh) yield* refresh(account)
        if (account.image !== previous) yield* dropAvatar(row.id, previous)
      })
    const result = file
      ? yield* withAvatar(row.id, file, commit, finish)
      : yield* commit(input.image).pipe(Effect.tap(finish), Effect.uninterruptible)
    return result.account
  }

  /** `username`'s avatar URL, or null. */
  *publicPicture(username: string) {
    return yield* this.users.picture(username).pipe(Effect.orDie)
  }

  private *profileRow(username: string) {
    const row = yield* this.byField('username', username)
    return row ?? (yield* new NotFound({ resource: 'profile' }))
  }

  private *toProfile(row: Pick<UserRow, 'id' | 'username' | 'bio' | 'image'>) {
    const viewer = yield* Viewer
    const following =
      Option.isSome(viewer) &&
      (yield* this.follows.get({ followerId: viewer.value.id, followedId: row.id }).pipe(Effect.orDie)) !== undefined
    return ProfileSerializer.serialize(row, { following }) satisfies Profile
  }

  /** `username`'s profile as the viewer sees it. */
  *profile(username: string) {
    return yield* this.toProfile(yield* this.profileRow(username))
  }

  /** Follows `username`; following twice is a no-op, following yourself a `ValidationError`. */
  *follow(username: string) {
    const viewer = yield* requireViewer
    const row = yield* this.profileRow(username)
    if (row.id === viewer.id) return yield* new ValidationError({ errors: { username: ['cannot follow yourself'] } })
    const follow = { followerId: viewer.id, followedId: row.id }
    const inserted = yield* this.follows.create(follow, { onConflict: 'ignore' }).pipe(Effect.orDie)
    if (inserted) yield* publish(new UserFollowed(follow))
    return yield* this.toProfile(row)
  }

  /** Unfollows `username`; unfollowing twice is a no-op. */
  *unfollow(username: string) {
    const viewer = yield* requireViewer
    const row = yield* this.profileRow(username)
    yield* this.follows.delete({ followerId: viewer.id, followedId: row.id }).pipe(Effect.orDie)
    return yield* this.toProfile(row)
  }
}

/**
 * The `Viewer` for a request presenting `token`: anonymous without one, `Unauthorized` for a malformed, tampered or
 * expired token, one naming a user that no longer exists, or one from a session since ended (signed out, or the
 * password changed).
 */
export const ViewerLive = (token: string | undefined) =>
  Layer.effect(
    Viewer,
    token === undefined
      ? Effect.succeedNone
      : Effect.gen(function* () {
          const subject = subjectOf(yield* Effect.mapError(verifyToken(token), () => new Unauthorized()))
          const row = subject && (yield* (yield* UserRepository).byId(subject.id).pipe(Effect.orDie))
          if (!row || row.sessionEpoch !== subject.epoch) return yield* new Unauthorized()
          return Option.some({ id: row.id, token, roles: row.roles })
        }),
  )
