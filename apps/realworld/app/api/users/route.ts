import { accessors, CollectionView } from '@sleekstack/start'
import type { NewUser, User } from '../../../modules/identity'
import { Identity } from '../../../modules/identity/services/identity'

/** `/api/users`. */
export default class extends CollectionView({
  name: ['user', 'users'],
  serialize: (user: User) => user,
  /** Registers a user: 201 with the user, token included. */
  create: ({ body }: { readonly body: NewUser }) => accessors(Identity).register(body),
}) {}
