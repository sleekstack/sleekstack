import { Effect, type Schema } from 'effect'
import type { Unauthorized, ValidationError } from '../../../errors'
import type { UpdateUser, User, Viewer } from '../../../modules/identity'
import type { Db } from '../../../modules/shared/services/db'
import { currentUser, updateUser } from '../../../modules/identity/services/identity'

type Answer = { readonly user: Schema.Schema.Type<typeof User> }

/** The signed-in user, with the token they presented. */
export const GET = (): Effect.Effect<Answer, Unauthorized, Db | Viewer> => Effect.map(currentUser, (user) => ({ user }))

/** Updates the signed-in user's given fields. */
export const PUT = (input: {
  readonly body: { readonly user: Schema.Schema.Type<typeof UpdateUser> }
}): Effect.Effect<Answer, Unauthorized | ValidationError, Db | Viewer> =>
  Effect.map(updateUser(input.body.user), (user) => ({ user }))
