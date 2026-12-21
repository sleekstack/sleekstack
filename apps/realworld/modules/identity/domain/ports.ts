import type { DecodeError, NetworkError } from '@sleekstack/start/client'
import { Context, type Effect, type Option } from 'effect'
import type { NotFound, Unauthorized } from '../../../errors'
import type { Account, Profile } from './record'

/** A signed-in viewer: their user id, the token they presented, and the roles their account holds. */
export interface SignedIn {
  readonly id: number
  readonly token: string
  readonly roles: ReadonlyArray<string>
}

/** Who is making the request, resolved once per request from its token; `None` is anonymous. */
export class Viewer extends Context.Service<Viewer, Option.Option<SignedIn>>()('realworld/identity/Viewer') {}

export type IdentityError = NotFound | Unauthorized | NetworkError | DecodeError

/** Finds only the signed-in Account. Other usernames fail with `NotFound`. */
export class AccountAdapter extends Context.Service<
  AccountAdapter,
  { readonly find: (username: string) => Effect.Effect<typeof Account.Encoded, IdentityError> }
>()('realworld/identity/AccountAdapter') {}

/** The Profile record's Record Adapter; `find` fails as `IdentityApi.profile` does. */
export class ProfileAdapter extends Context.Service<
  ProfileAdapter,
  { readonly find: (username: string) => Effect.Effect<typeof Profile.Encoded, IdentityError> }
>()('realworld/identity/ProfileAdapter') {}
