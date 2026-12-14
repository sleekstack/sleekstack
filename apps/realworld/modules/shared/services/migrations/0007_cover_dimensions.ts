import { Db } from '@sleekstack/db'
import { Effect } from 'effect'

export default Effect.gen(function* () {
  const sql = yield* Db
  yield* sql`ALTER TABLE articles ADD COLUMN cover_width INTEGER`
  yield* sql`ALTER TABLE articles ADD COLUMN cover_height INTEGER`
})
