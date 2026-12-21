import { CollectionController, type Ordering } from '@sleekstack/start'
import type { Article, NewArticle } from '../../../modules/articles'
import { Articles } from '../../../modules/articles/services/articles'

/** `/api/articles`: `Articles` answers serialized articles. */
export default class extends CollectionController({
  name: ['article', 'articles'],
  dependencies: { articles: Articles },
  serializer: (article: Article) => article,
  ordering: ['createdAt'],
}) {
  /**
   * Articles filtered by tag, author, favoriting user and published days (`since`, `until`: `YYYY-MM-DD`, both included),
   * newest first unless `ordering` is `createdAt`; a non-numeric `limit` or `offset`, a malformed day, or another
   * ordering field is 422.
   */
  *list({
    query,
    orderBy,
  }: {
    readonly orderBy: Ordering
    readonly query: {
      readonly limit?: string
      readonly offset?: string
      readonly tag?: string
      readonly author?: string
      readonly favorited?: string
      readonly since?: string
      readonly until?: string
      readonly ordering?: string
    }
  }) {
    const [[, direction] = ['createdAt', 'desc'] as const] = orderBy
    const page = yield* this.articles.list(query, direction)
    return { rows: page.articles, count: page.articlesCount }
  }

  /** Publishes an article by the signed-in viewer: 201 with the article. */
  *create({ body }: { readonly body: NewArticle }) {
    return yield* this.articles.create(body)
  }
}
