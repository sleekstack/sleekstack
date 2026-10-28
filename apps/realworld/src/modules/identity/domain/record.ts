import { defineRecord, type RecordAdapter } from '@sleekstack/model'
import type { DecodeError, NetworkError } from '@sleekstack/start/client'
import { Context, Schema } from 'effect'
import type { NotFound, Unauthorized } from '../../../errors'
import { Account, Profile } from './model'

/** What the identity adapters fail with: `IdentityApi`'s errors and the client's; `NotFound` for an unknown user. */
type IdentityError = NotFound | Unauthorized | NetworkError | DecodeError

const profileFields = { id: Schema.String, ...Profile.fields }
type ProfileWire = Schema.Struct.Encoded<typeof profileFields>

/** The Profile record's wire form of `profile`: its id is the username. */
export const profileWire = (profile: Profile): ProfileWire => ({ ...profile, id: profile.username })

/** The Profile record's Record Adapter; `find` fails as `IdentityApi.profile` does. */
export class ProfileAdapter extends Context.Tag('realworld/identity/ProfileAdapter')<
  ProfileAdapter,
  RecordAdapter<ProfileWire, unknown, IdentityError>
>() {}

// Article and Comment embed their author, not a `ref` here: the wire carries it whole, and a ref would split each push.
/** A user as the viewer sees them, keyed by username; a follow goes through `IdentityApi`, never `commit`. */
export const ProfileRecord = defineRecord('profile', { fields: profileFields, adapter: ProfileAdapter })

const accountFields = { id: Schema.String, ...Account.fields }
type AccountWire = Schema.Struct.Encoded<typeof accountFields>

/**
 * The Account record's wire form of `account`: its id is the username. Built field by field, so a token the value
 * carries (the in-process `IdentityApi.current` answers the full `User`) never reaches the map or a query cache.
 */
export const accountWire = ({ email, username, bio, image }: Account): AccountWire => ({
  id: username,
  email,
  username,
  bio,
  image,
})

/** The Account record's Record Adapter; `find` fails as `IdentityApi.current` does, and `NotFound` for anyone else. */
export class AccountAdapter extends Context.Tag('realworld/identity/AccountAdapter')<
  AccountAdapter,
  RecordAdapter<AccountWire, unknown, IdentityError>
>() {}

/** The signed-in user, keyed by username, without the token; it saves through `IdentityApi`, never `commit`. */
export const AccountRecord = defineRecord('account', { fields: accountFields, adapter: AccountAdapter })
