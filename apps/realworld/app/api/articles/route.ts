import { CollectionController } from '@sleekstack/start'
import type { Article, NewArticle } from '../../../modules/articles'
import { Articles } from '../../../modules/articles/services/articles'

/** `/api/articles`: `Articles` answers serialized articles. */
export default class extends CollectionController({
  name: ['article', 'articles'],
  dependencies: { articles: Articles },
  serializer: (article: Article) => article,
}) {
  /**
   * Articles filtered by tag, author, favoriting user and published days (`since`, `until`: `YYYY-MM-DD`, both included),
   * newest first; a non-numeric `limit` or `offset`, or a malformed day, is 422.
   */
  *list({
    query,
  }: {
    readonly query: {
      readonly limit?: string
      readonly offset?: string
      readonly tag?: string
      readonly author?: string
      readonly favorited?: string
      readonly since?: string
      readonly until?: string
    }
  }) {
    const page = yield* this.articles.list(query)
    return { rows: page.articles, count: page.articlesCount }
  }

  /** Publishes an article by the signed-in viewer: 201 with the article. */
  *create({ body }: { readonly body: NewArticle }) {
    return yield* this.articles.create(body)
  }
}
