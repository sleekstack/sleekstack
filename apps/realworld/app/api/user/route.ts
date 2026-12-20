import { DetailController } from '@sleekstack/start'
import type { UpdateUser, User } from '../../../modules/identity'
import { Identity } from '../../../modules/identity/services/identity'

/** `/api/user`, the signed-in user. */
export default class extends DetailController({
  name: ['user', 'users'],
  dependencies: { identity: Identity },
  serializer: (user: User) => user,
}) {
  /** The signed-in user, with the token they presented. */
  *retrieve() {
    return yield* this.identity.current()
  }

  /** Updates the signed-in user's given fields; a new password ends the other sessions and answers with a new token. */
  *update({ body }: { readonly body: UpdateUser }) {
    return yield* this.identity.updateUser(body)
  }
}
