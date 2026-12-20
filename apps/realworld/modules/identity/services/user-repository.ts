import { Repository } from '@sleekstack/model/server'
import { Struct } from 'effect'
import { type Selectable, sql } from 'kysely'
import { Account } from '../domain/record'
import { models, type Tables, UserModel } from '../../shared/models'

const accountFields = ['id', 'sessionEpoch', ...Struct.keys(Account.fields)] as const
const userFields = [...accountFields, 'passwordHash'] as const
const contactFields = ['email', 'username'] as const
const resetFields = [...contactFields, 'passwordHash'] as const
const verificationFields = [...contactFields, 'emailVerifiedAt'] as const

type StoredUser = Selectable<Tables['users']>
export type UserRow = Pick<StoredUser, (typeof userFields)[number]>
export type UserField = (typeof contactFields)[number]
type SettingsChanges = Partial<Pick<StoredUser, UserField | 'passwordHash' | 'bio' | 'image' | 'weeklyDigest'>>
type VerificationState = Pick<StoredUser, 'email' | 'emailVerifiedAt'>

/** The users' Repository: the default `create` and `get` register and find a user; its own queries read accounts. */
export class UserRepository extends Repository<UserRepository, Tables>()(UserModel, undefined, { models }) {
  // A one-time link carries the id as text; both Dialects compare it to the integer key.
  private whereId(id: number | string) {
    return this.selectFrom().where('id', '=', sql<number>`${id}`)
  }
  private *byIdFields<K extends keyof StoredUser>(id: number | string, fields: ReadonlyArray<K>, lock?: 'update') {
    const select = this.whereId(id).select(fields).$castTo<Pick<StoredUser, K>>()
    return (yield* this.run(lock && this.dialect === 'pg' ? select.forUpdate() : select)).at(0)
  }

  *byId(id: number) {
    return yield* this.byIdFields(id, accountFields)
  }
  // NOCASE on SQLite and citext on Postgres make both lookups case-insensitive.
  *byField(field: UserField, value: string) {
    return yield* this.get(field === 'email' ? { email: value } : { username: value })
  }
  *updateSettings(id: number, epoch: number, changes: SettingsChanges) {
    const previous = yield* this.byIdFields(id, accountFields, 'update')
    if (!previous || previous.sessionEpoch !== epoch) return
    if (!Object.keys(changes).length) return { row: previous, previousImage: previous.image }
    yield* this.run(
      this.updateTable()
        .set((eb) => ({
          ...changes,
          ...(changes.passwordHash && { sessionEpoch: eb('sessionEpoch', '+', 1) }),
        }))
        .where('id', '=', id),
    )
    return { row: (yield* this.byId(id))!, previousImage: previous.image }
  }
  *revokeSessions(id: number) {
    yield* this.run(
      this.updateTable()
        .set((eb) => ({ sessionEpoch: eb('sessionEpoch', '+', 1) }))
        .where('id', '=', id),
    )
  }
  *picture(username: string) {
    return (yield* this.get({ username }))?.image ?? null
  }
  *contact(id: number) {
    return yield* this.byIdFields(id, contactFields)
  }
  *username(id: number) {
    return (yield* this.byIdFields(id, ['username']))?.username
  }
  *email(id: number) {
    return (yield* this.byIdFields(id, ['email']))?.email
  }
  *weeklyDigest(id: number) {
    return (yield* this.byIdFields(id, ['weeklyDigest']))?.weeklyDigest
  }
  *digestEmail(id: number) {
    const [recipient] = yield* this.run(
      this.selectFrom().select('email').where('id', '=', id).where('weeklyDigest', '=', true),
    )
    return recipient?.email
  }
  *passwordReset(id: number | string) {
    return yield* this.byIdFields(id, resetFields)
  }
  *emailVerification(id: number | string) {
    return yield* this.byIdFields(id, verificationFields)
  }
  *resetPassword(id: number | string, expectedHash: string, hash: string) {
    const updated = yield* this.run(
      this.updateTable()
        .set((eb) => ({ passwordHash: hash, sessionEpoch: eb('sessionEpoch', '+', 1) }))
        .where('id', '=', sql<number>`${id}`)
        .where('passwordHash', '=', expectedHash)
        .returning('id'),
    )
    return updated.length > 0
  }
  *confirmEmail(id: number | string, expected: VerificationState, at: string) {
    // Link state, unlike account lookup, compares the exact spelling of the email.
    const email =
      this.dialect === 'pg'
        ? sql<string>`cast(${sql.ref('email')} as text) collate "C"`
        : sql<string>`${sql.ref('email')} collate binary`
    const verified = expected.emailVerifiedAt
    const updated = yield* this.run(
      this.updateTable()
        .set({ emailVerifiedAt: at })
        .where('id', '=', sql<number>`${id}`)
        .where((eb) => eb(email, '=', expected.email))
        .$if(verified === null, (q) => q.where('emailVerifiedAt', 'is', null))
        .$if(verified !== null, (q) => q.where('emailVerifiedAt', '=', verified))
        .returning('id'),
    )
    return updated.length > 0
  }
}
