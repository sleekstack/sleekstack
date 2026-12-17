import { factory } from '@sleekstack/db'
import { accessors } from '@sleekstack/start'
import { NewUser } from '..'
import { Identity } from './identity'

/** Users for tests and seeds, registered as a visitor registers: `user<n>`, `user<n>@conduit.test`, password `password`. */
export const userFactory = factory({
  schema: NewUser,
  defaults: (n) => ({ username: `user${n}`, email: `user${n}@conduit.test`, password: 'password' }),
  create: accessors(Identity).register,
})
