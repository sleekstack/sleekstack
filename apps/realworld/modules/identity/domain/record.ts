import { defineRecord, type RecordAdapter } from '@sleekstack/model'
import { Context, Schema } from 'effect'
import { Profile } from './model'
import type { IdentityError } from './ports'

const profileFields = { id: Schema.String, ...Profile.fields }
type ProfileWire = Schema.Struct.Encoded<typeof profileFields>

/** The Profile record's wire form of `profile`: its id is the username. */
export const profileWire = (profile: Profile): ProfileWire => ({ ...profile, id: profile.username })

/** The Profile record's Record Adapter; `find` fails as `IdentityApi.profile` does. */
export class ProfileAdapter extends Context.Service<ProfileAdapter, RecordAdapter<ProfileWire, IdentityError>>()(
  'realworld/identity/ProfileAdapter',
) {}

// Article and Comment embed their author, not a `ref` here: the wire carries it whole, and a ref would split each push.
/** A user as the viewer sees them, keyed by username; a follow goes through `IdentityApi`. */
export const ProfileRecord = defineRecord('profile', { fields: profileFields, adapter: ProfileAdapter })
