import { Repository } from '@sleekstack/model/server'
import type { Selectable } from 'kysely'
import { DraftModel, models, type Tables } from '../../shared/models'

type DraftRecord = Selectable<Tables['drafts']>
export type DraftRow = Omit<DraftRecord, 'authorId' | 'target' | 'updatedAt'>

/** The drafts' Repository: the default `get` reads one draft; `upsert` saves one; its own queries read its article's tags and follow a rename. */
export class DraftRepository extends Repository<DraftRepository, Tables>()(DraftModel, undefined, { models }) {
  *tagNames(articleId: number) {
    const rows = yield* this.run(
      this.query
        .selectFrom('tags')
        .innerJoin('article_tags', 'article_tags.tagId', 'tags.id')
        .select('tags.name')
        .where('article_tags.articleId', '=', articleId)
        .orderBy('tags.name'),
    )
    return rows.map(({ name }) => name)
  }

  *renameTarget(articleId: number, nextSlug: string) {
    yield* this.run(this.updateTable().set({ target: nextSlug }).where('articleId', '=', articleId))
  }
}
