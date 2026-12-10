import { Layer } from 'effect'
import { Users } from './services'

/** Provides `Users` to every Controller and wrap. */
export default Layer.succeed(Users, { name: (id) => String(id) })
