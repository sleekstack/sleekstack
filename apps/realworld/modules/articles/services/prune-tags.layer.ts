import { handle } from '@sleekstack/jobs'
import { Effect } from 'effect'
import { Db } from '../../shared/services/db'
import { PruneTags } from './prune-tags'

/** Runs `PruneTags`: a tag stays while any article still has it. */
export default handle(PruneTags, () =>
  Effect.flatMap(Db, (sql) => sql`DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM article_tags)`),
)
