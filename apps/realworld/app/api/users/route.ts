import { CollectionController } from '@sleekstack/start'
import type { NewUser, User } from '../../../modules/identity'
import { Identity } from '../../../modules/identity/services/identity'

/** `/api/users`. */
export default class extends CollectionController({
  name: ['user', 'users'],
  dependencies: { identity: Identity },
  serializer: (user: User) => user,
}) {
  /** Registers a user: 201 with the user, token included. */
  *create({ body }: { readonly body: NewUser }) {
    return yield* this.identity.register(body)
  }
}
