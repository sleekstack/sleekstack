import { defineModel } from '@sleekstack/model'
import { Effect, Schema, Struct } from 'effect'
import { requiredText, validateFields } from '../../../errors'
import { AccountAdapter } from './ports'

/** Credentials belong to specific requests, never to Account reads, Drafts or Records. */
const account = defineModel('account', {
  id: 'username',
  fields: {
    email: Schema.String,
    username: Schema.String,
    bio: Schema.NullOr(Schema.String),
    image: Schema.NullOr(Schema.String),
  },
  writable: ['email', 'username', 'bio', 'image'],
  create: { email: requiredText, username: requiredText },
})
export const Account = account.schema
export type Account = typeof Account.Type
export const AccountModel = account.withAdapter({
  find: (username) => Effect.flatMap(AccountAdapter, (adapter) => adapter.find(username)),
})

// In-process `IdentityApi.current` can return a token. Copy only the Account fields.
export const accountWire = ({ email, username, bio, image }: Account): typeof Account.Encoded => ({
  email,
  username,
  bio,
  image,
})

/** Only the RealWorld REST response includes the token. The browser receives an Account. */
export const User = Schema.Struct({ ...Account.fields, token: Schema.String })
export type User = typeof User.Type

/** A public profile is a projection, not a second writable copy of an account. */
export const Profile = Schema.Struct({
  ...Struct.pick(Account.fields, ['username', 'bio', 'image']),
  following: Schema.Boolean,
})
export type Profile = typeof Profile.Type

// Wire Schemas accept blank text. The service checks it after throttling or authenticating the viewer.
const draft = AccountModel.draftSchema.fields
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
  username: AccountModel.createSchema.fields.username,
  email: AccountModel.createSchema.fields.email,
  password: requiredText,
})
export const validateNewUser = validateFields(registration)
export const validateLoginUser = validateFields(registration.mapFields(Struct.omit(['username'])))

// Settings sends an empty string to keep the current password. Whitespace alone is still invalid.
export const validateUpdateUser = validateFields(
  Schema.Struct({
    ...AccountModel.updateSchema.fields,
    password: Schema.optional(Schema.Union([Schema.Literal(''), requiredText])),
  }),
)
