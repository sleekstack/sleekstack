import type { Cache, TooManyRequests } from '@sleekstack/cache'
import type { AuthSecret } from '@sleekstack/auth'
import { Effect } from 'effect'
import type { Forbidden, ValidationError } from '../../../../errors'
import type { LoginUser, User } from '../../../../modules/identity'
import type { Db } from '../../../../modules/shared/services/db'
import { login } from '../../../../modules/identity/services/identity'

/** Signs a user in: the user, token included. */
export const POST = (input: {
  readonly body: { readonly user: LoginUser }
}): Effect.Effect<{ readonly user: User }, ValidationError | Forbidden | TooManyRequests, Db | AuthSecret | Cache> =>
  Effect.map(login(input.body.user), (user) => ({ user }))
