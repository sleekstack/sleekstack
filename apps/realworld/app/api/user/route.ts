import { accessors, DetailView } from '@sleekstack/start'
import { Effect } from 'effect'
import type { UpdateUser, User } from '../../../modules/identity'
import { Identity } from '../../../modules/identity/services/identity'

/** `/api/user`, the signed-in user. */
export default class extends DetailView({
  name: ['user', 'users'],
  serialize: (user: User) => user,
  /** The signed-in user, with the token they presented. */
  retrieve: () => accessors(Identity).current(),
  /** Updates the signed-in user's given fields; a new password ends the other sessions and answers with a new token. */
  update: ({ body }: { readonly body: UpdateUser }) =>
    // `accessors` drops `updateUser`'s type parameter, so call the Service directly.
    Effect.gen(function* () {
      return yield* (yield* Identity).updateUser(body)
    }),
}) {}
