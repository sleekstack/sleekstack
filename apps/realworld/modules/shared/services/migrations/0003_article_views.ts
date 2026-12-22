import { Effect } from 'effect'
import { Db } from '@sleekstack/db'

/** How many times each article's page was opened: `after()` adds one once the article has been answered. */
export default Effect.flatMap(Db, (sql) => sql`ALTER TABLE articles ADD COLUMN views INTEGER NOT NULL DEFAULT 0`)
