import { Effect } from 'effect'
import { type Account, AccountModel, accountWire, type Profile } from '../domain/model'
import { ProfileRecord, profileWire } from '../domain/record'

/** Pushes the `profiles` of `loaded`, a page's Loader result, once per Store, except one followed after it started. */
export const enterProfiles = (loaded: object, profiles: ReadonlyArray<Profile>) =>
  ProfileRecord.enter(loaded, profiles.map(profileWire))

/** Pushes `profile`, a follow's or unfollow's answer: no load that started before it replaces it. */
export const pushFollowed = (profile: Profile) => ProfileRecord.acknowledge(profileWire(profile))

/** Pushes `account`, a sign-in's or a settings save's answer, or the settings page's loaded account. */
export const pushAccount = (account: Account) => Effect.orDie(AccountModel.push(accountWire(account)))

/** Evicts every Profile record, and every Account record but `viewer`'s (the write that made them the viewer pushed it). */
export const evictIdentity = (viewer: string | null) =>
  Effect.andThen(
    ProfileRecord.evictAll(),
    AccountModel.evictAll((name) => name === viewer),
  )

/** Pushes `loaded`, a page's signed-in account, once per Store: a re-render never puts it back over a save's answer. */
export const enterAccount = (loaded: Account) => AccountModel.enter(loaded, [accountWire(loaded)])

/** The Profile record of `profile`'s username, else `profile` itself (never pushed, or evicted). */
export const useProfileRecord = (profile: Profile) => ProfileRecord.use({ ...profile, id: profile.username })
