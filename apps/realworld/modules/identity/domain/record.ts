import { defineRecord, defineSerializer } from '@sleekstack/record'
import { Schema, Struct } from 'effect'
import { requiredText, validateFields } from '../../../errors'
import { UserModel } from '../../shared/models'
import { AccountAdapter, ProfileAdapter } from './ports'

/** Credentials belong to specific requests, never to Account reads, Drafts or Records: no password or session column. */
export const AccountSerializer = defineSerializer(UserModel, { fields: ['email', 'username', 'bio', 'image'] })

const account = defineRecord('account', {
  id: 'username',
  fields: AccountSerializer.fields,
  writable: ['email', 'username', 'bio', 'image'],
  create: { email: requiredText, username: requiredText },
})
export const Account = account.schema
export type Account = typeof Account.Type
export const AccountRecord = account.withAdapter(AccountAdapter)

// In-process `IdentityApi.current` can return a token. Copy only the Account fields.
export const accountWire = (account: Account): typeof Account.Encoded => AccountSerializer.serialize(account)

/** Only the RealWorld REST response includes the token. The browser receives an Account. */
export const User = Schema.Struct({ ...Account.fields, token: Schema.String })
export type User = typeof User.Type

/** A public profile is a projection, not a second writable copy of an account. A row holds no `following`. */
export const ProfileSerializer = defineSerializer(UserModel, {
  fields: ['username', 'bio', 'image'],
  extra: { following: Schema.Boolean },
})
export const Profile = ProfileSerializer.schema
export type Profile = typeof Profile.Type

// Article and Comment embed their author, not a `ref` here: the wire carries it whole, and a ref would split each push.
/** A user as the viewer sees them, keyed by username; a follow goes through `IdentityApi`. */
export const ProfileRecord = defineRecord('profile', { id: 'username', fields: Profile.fields }).withAdapter(
  ProfileAdapter,
)

// Wire Schemas accept blank text. The service checks it after throttling or authenticating the viewer.
const draft = AccountRecord.draftSchema.fields
export const NewUser = Schema.Struct({ username: draft.username, email: draft.email, password: Schema.String })
export type NewUser = typeof NewUser.Type
export const LoginUser = NewUser.mapFields(Struct.omit(['username']))
export type LoginUser = typeof LoginUser.Type
export const UpdateUser = Schema.Struct({
  ...Struct.map(draft, Schema.optional),
  password: Schema.optional(Schema.String),
})
export type UpdateUser = typeof UpdateUser.Type

const registration = Schema.Struct({
  username: AccountRecord.createSchema.fields.username,
  email: AccountRecord.createSchema.fields.email,
  password: requiredText,
})
export const validateNewUser = validateFields(registration)
export const validateLoginUser = validateFields(registration.mapFields(Struct.omit(['username'])))

// Settings sends an empty string to keep the current password. Whitespace alone is still invalid.
export const validateUpdateUser = validateFields(
  Schema.Struct({
    ...AccountRecord.updateSchema.fields,
    password: Schema.optional(Schema.Union([Schema.Literal(''), requiredText])),
  }),
)
