import type { AuthSecret } from '@sleekstack/auth'
import { ResponseStatus } from '@sleekstack/start'
import { Effect, type Schema } from 'effect'
import type { ValidationError } from '../../../errors'
import type { NewUser, User } from '../../../modules/identity'
import type { Db } from '../../../modules/shared/services/db'
import { register } from '../../../modules/identity/services/identity'

/** Registers a user: 201 with the user, token included. */
export const POST = (input: {
  readonly body: { readonly user: Schema.Schema.Type<typeof NewUser> }
}): Effect.Effect<
  { readonly user: Schema.Schema.Type<typeof User> },
  ValidationError,
  Db | AuthSecret | ResponseStatus
> =>
  register(input.body.user).pipe(
    Effect.map((user) => ({ user })),
    Effect.zipLeft(ResponseStatus.set(201)),
  )
