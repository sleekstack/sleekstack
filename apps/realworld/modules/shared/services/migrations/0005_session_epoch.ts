import { Effect } from 'effect'
import { Db } from '@sleekstack/db'

/**
 * Which of a user's tokens are still good: a token names the epoch it was signed in, and signing out or changing the
 * password moves the epoch on, so every token signed before stops working.
 */
export default Effect.flatMap(Db, (sql) => sql`ALTER TABLE users ADD COLUMN session_epoch INTEGER NOT NULL DEFAULT 0`)
