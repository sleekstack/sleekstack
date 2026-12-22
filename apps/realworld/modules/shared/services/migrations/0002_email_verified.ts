import { Effect } from 'effect'
import { Db } from '@sleekstack/db'

/** When the user confirmed their email (the link mailed on registration); null until then. */
export default Effect.flatMap(Db, (sql) => sql`ALTER TABLE users ADD COLUMN email_verified_at TEXT`)
