import { handle } from '@sleekstack/jobs'
import { Effect } from 'effect'
import { ArticleRepository } from './article-repository'
import { PruneTags } from './prune-tags'

/** Runs `PruneTags`: a tag stays while any article still has it. */
export default handle(PruneTags, () => Effect.flatMap(ArticleRepository, (articles) => articles.pruneTags()))
