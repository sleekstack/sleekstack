import type { RecordAdapter } from '@sleekstack/model'
import type { DecodeError, NetworkError } from '@sleekstack/start/client'
import { Context, type Option } from 'effect'
import type { NotFound, Unauthorized } from '../../../errors'
import type { Account } from './model'

/** A signed-in viewer: their user id and the token they presented. */
export interface SignedIn {
  readonly id: number
  readonly token: string
}

/** Who is making the request, resolved once per request from its token; `None` is anonymous. */
export class Viewer extends Context.Service<Viewer, Option.Option<SignedIn>>()('realworld/identity/Viewer') {}

export type IdentityError = NotFound | Unauthorized | NetworkError | DecodeError

/** Finds only the signed-in Account. Other usernames fail with `NotFound`. */
export class AccountAdapter extends Context.Service<
  AccountAdapter,
  RecordAdapter<typeof Account.Encoded, IdentityError>
>()('realworld/identity/AccountAdapter') {}
