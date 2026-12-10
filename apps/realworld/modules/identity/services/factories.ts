import { factory } from '@sleekstack/db'
import { NewUser } from '..'
import { register } from './identity'

/** Users for tests and seeds, registered as a visitor registers: `user<n>`, `user<n>@conduit.test`, password `password`. */
export const userFactory = factory({
  schema: NewUser,
  defaults: (n) => ({ username: `user${n}`, email: `user${n}@conduit.test`, password: 'password' }),
  create: register,
})
