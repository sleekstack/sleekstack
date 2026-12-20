import { CollectionController } from '@sleekstack/start'
import { Articles } from '../../../modules/articles/services/articles'

/** `/api/tags`. */
export default class extends CollectionController({
  name: ['tag', 'tags'],
  dependencies: { articles: Articles },
  serializer: (tag: string) => tag,
}) {
  /** Every tag in use, by name. */
  *list() {
    return yield* this.articles.tags()
  }
}
