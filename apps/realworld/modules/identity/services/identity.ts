import { type SqlError, transaction, unique } from '@sleekstack/db'
import { type AuthSecret, hashPassword, signToken, verifyPassword, verifyToken } from '@sleekstack/auth'
import { rateLimit, TooManyRequests } from '@sleekstack/cache'
import { publish } from '@sleekstack/events'
import { clientAddress, type FormFeedback } from '@sleekstack/start'
import { Storage, type Upload } from '@sleekstack/storage'
import { removeAvatar, withAvatar } from './avatar'
import { Effect, Layer, Option } from 'effect'
import { Forbidden, NotFound, Unauthorized, ValidationError } from '../../../errors'
import {
  type LoginUser,
  type NewUser,
  type Profile,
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
import {
  deleteFollow,
  insertFollow,
  insertUser,
  selectFollow,
  selectPicture,
  selectUserByField,
  selectUserById,
  updateUserRow,
  type UserChanges,
  type UserField,
  type UserRow as Row,
} from './identity-queries'

/** The first row of `query`, a SQL failure being a defect. */
const one = <A>(query: Effect.Effect<ReadonlyArray<A>, SqlError>) =>
  Effect.map(Effect.orDie(query), (rows): A | undefined => rows[0])

const byId = (id: number) => Effect.flatMap(Db, (sql) => one(selectUserById(sql, id)))
// NOCASE on SQLite and citext on Postgres make both lookups case-insensitive.
export const byField = (field: UserField, value: string) =>
  Effect.flatMap(Db, (sql) => one(selectUserByField(sql, field, value)))

const toUser = (row: Row, token: string): User => ({
  email: row.email,
  token,
  username: row.username,
  bio: row.bio,
  image: row.image,
})

const TAKEN = ['has already been taken']

/** `has already been taken` for each of `fields` another user (not `self`) holds. */
const requireFree = (fields: Pick<UpdateUser, UserField>, self?: number) =>
  Effect.gen(function* () {
    const errors: Record<string, ReadonlyArray<string>> = {}
    for (const field of ['email', 'username'] as const) {
      const value = fields[field]
      if (value === undefined) continue
      const row = yield* byField(field, value)
      if (row && row.id !== self) errors[field] = TAKEN
    }
    if (Object.keys(errors).length)
      return yield* new ValidationError({
        errors,
        reasons: Object.fromEntries(Object.keys(errors).map((k) => [k, 'taken' as const])),
      })
  })

// A concurrent write can take the email or username between the check and the write; the unique index catches it.
const write = <A>(query: Effect.Effect<A, SqlError>) =>
  Effect.catchTag(unique(query), 'UniqueViolation', (taken) =>
    taken.table === 'users' && (taken.column === 'email' || taken.column === 'username')
      ? Effect.fail(new ValidationError({ errors: { [taken.column]: TAKEN }, reasons: { [taken.column]: 'taken' } }))
      : Effect.die(taken),
  )

/** A token naming the user and their session epoch: it stops working once the epoch moves on. */
const signed = (row: Row): Effect.Effect<string, never, AuthSecret> => signToken(`${row.id}.${row.session_epoch}`)

/** The user id and session epoch a token's subject names; a subject of another shape (an older token) is `undefined`. */
const subjectOf = (subject: number | string) => {
  const match = typeof subject === 'string' ? /^(\d+)\.(\d+)$/.exec(subject) : null
  return match ? { id: Number(match[1]), epoch: Number(match[2]) } : undefined
}

/**
 * Ends every session of the signed-in viewer, on every device and API client: their tokens stop working. Nothing for
 * an anonymous viewer.
 */
export const revokeSessions = Effect.gen(function* () {
  const viewer = yield* Viewer
  if (Option.isNone(viewer)) return
  const sql = yield* Db
  yield* sql`UPDATE users SET session_epoch = session_epoch + 1 WHERE id = ${viewer.value.id}`.pipe(Effect.orDie)
})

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

/** Registers a user and signs them in. */
export const register = (fields: NewUser) =>
  Effect.gen(function* () {
    yield* throttle('register', fields.email ?? '')
    const input = yield* validateNewUser(fields)
    const email = input.email.trim()
    const username = input.username.trim()
    yield* requireFree({ email, username })
    const hash = yield* hashPassword(input.password)
    const sql = yield* Db
    const [inserted] = yield* write(insertUser(sql, { email, username, password_hash: hash }))
    const row = (yield* byId(inserted!.id))!
    yield* publish(new UserRegistered({ userId: row.id, username: row.username, email: row.email }))
    return toUser(row, yield* signed(row))
  })

const WRONG_LOGIN = new Forbidden({ errors: { 'email or password': ['is invalid'] } })

/** Signs a user in; an unknown email and a wrong password fail alike. */
export const login = (fields: LoginUser) =>
  Effect.gen(function* () {
    yield* throttle('login', fields.email ?? '')
    const input = yield* validateLoginUser(fields)
    const row = yield* byField('email', input.email.trim())
    // An unknown email still pays for a hash, so timing does not tell which emails exist.
    const ok = row
      ? yield* verifyPassword(input.password, row.password_hash)
      : yield* hashPassword(input.password).pipe(Effect.as(false))
    if (!row || !ok) return yield* WRONG_LOGIN
    return toUser(row, yield* signed(row))
  })

/** The signed-in viewer, or `Unauthorized`. */
export const requireViewer = Effect.flatMap(Viewer, (viewer) =>
  Option.match(viewer, { onNone: () => Effect.fail(new Unauthorized()), onSome: Effect.succeed }),
)

const viewerRow = Effect.gen(function* () {
  const viewer = yield* requireViewer
  const row = yield* byId(viewer.id)
  if (!row) return yield* new Unauthorized()
  return { row, token: viewer.token }
})

/** The signed-in user, with the token they presented. */
export const currentUser = Effect.map(viewerRow, ({ row, token }) => toUser(row, token))

/** A linked URL or another viewer's key never belongs to this replacement. */
const dropAvatar = (id: number, previous: string | null) =>
  Effect.flatMap(Storage, (storage) => {
    const root = storage.url('')
    return previous?.startsWith(storage.url(`avatars/${id}-`)) ? removeAvatar(previous.slice(root.length)) : Effect.void
  })

export const updateUser = <R = never>(
  fields: UpdateUser,
  file?: Upload,
  refresh?: (user: User) => Effect.Effect<void, never, R>,
) =>
  Effect.gen(function* () {
    const { row, token } = yield* viewerRow
    const input = yield* validateUpdateUser(fields)
    const email = input.email?.trim()
    const username = input.username?.trim()
    yield* requireFree({ email, username }, row.id)
    const hash = input.password ? yield* hashPassword(input.password) : undefined
    const sql = yield* Db
    const commit = (image: string | null | undefined) =>
      Effect.gen(function* () {
        const previous = yield* one(selectUserById(sql, row.id, 'update'))
        if (!previous || previous.session_epoch !== row.session_epoch) return yield* new Unauthorized()
        const changes: UserChanges = {
          ...(email && { email }),
          ...(username && { username }),
          ...(hash && { password_hash: hash, session_epoch: previous.session_epoch + 1 }),
          ...(input.bio !== undefined && { bio: input.bio }),
          ...(image !== undefined && { image }),
        }
        if (Object.keys(changes).length) yield* write(updateUserRow(sql, row.id, changes))
        const updated = (yield* byId(row.id))!
        return { account: toUser(updated, hash ? yield* signed(updated) : token), previous: previous.image }
      }).pipe(transaction(sql))
    const finish = ({ account, previous }: { account: User; previous: string | null }) =>
      Effect.gen(function* () {
        if (refresh) yield* refresh(account)
        if (account.image !== previous) yield* dropAvatar(row.id, previous)
      })
    const result = file
      ? yield* withAvatar(row.id, file, commit, finish)
      : yield* commit(input.image).pipe(Effect.tap(finish), Effect.uninterruptible)
    return result.account
  })

export const publicPicture = (username: string) =>
  Effect.flatMap(Db, (sql) => Effect.map(one(selectPicture(sql, username)), (row) => row?.image ?? null))

const profileRow = (username: string) =>
  Effect.flatMap(byField('username', username), (row) =>
    row ? Effect.succeed(row) : Effect.fail(new NotFound({ resource: 'profile' })),
  )

const toProfile = (row: Row) =>
  Effect.gen(function* () {
    const viewer = yield* Viewer
    const sql = yield* Db
    const following =
      Option.isSome(viewer) &&
      (yield* one(selectFollow(sql, { follower_id: viewer.value.id, followed_id: row.id }))) !== undefined
    return { username: row.username, bio: row.bio, image: row.image, following } satisfies Profile
  })

/** `username`'s profile as the viewer sees it. */
export const profile = (username: string) => Effect.flatMap(profileRow(username), toProfile)

/** Follows `username`; following twice is a no-op, following yourself a `ValidationError`. */
export const follow = (username: string) =>
  Effect.gen(function* () {
    const viewer = yield* requireViewer
    const row = yield* profileRow(username)
    if (row.id === viewer.id) return yield* new ValidationError({ errors: { username: ['cannot follow yourself'] } })
    const sql = yield* Db
    const inserted = yield* insertFollow(sql, { follower_id: viewer.id, followed_id: row.id }).pipe(Effect.orDie)
    if (inserted.length) yield* publish(new UserFollowed({ followerId: viewer.id, followedId: row.id }))
    return yield* toProfile(row)
  })

/** Unfollows `username`; unfollowing twice is a no-op. */
export const unfollow = (username: string) =>
  Effect.gen(function* () {
    const viewer = yield* requireViewer
    const row = yield* profileRow(username)
    const sql = yield* Db
    yield* deleteFollow(sql, { follower_id: viewer.id, followed_id: row.id }).pipe(Effect.orDie)
    return yield* toProfile(row)
  })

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
          const row = subject && (yield* byId(subject.id))
          if (!row || row.session_epoch !== subject.epoch) return yield* new Unauthorized()
          return Option.some({ id: row.id, token })
        }),
  )
