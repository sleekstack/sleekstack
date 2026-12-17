import type { Cache, TooManyRequests } from '@sleekstack/cache'
import type { AuthSecret } from '@sleekstack/auth'
import { Controller, type Gen } from '@sleekstack/start'
import type { Forbidden, ValidationError } from '../../../../errors'
import type { LoginUser, User } from '../../../../modules/identity'
import { Identity } from '../../../../modules/identity/services/identity'

export default class extends Controller({ identity: Identity }) {
  /** Signs a user in: the user, token included. */
  *POST(input: {
    readonly body: { readonly user: LoginUser }
  }): Gen<{ readonly user: User }, ValidationError | Forbidden | TooManyRequests, AuthSecret | Cache> {
    return { user: yield* this.identity.login(input.body.user) }
  }
}
