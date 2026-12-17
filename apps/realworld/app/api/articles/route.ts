import { accessors, CollectionView } from '@sleekstack/start'
import { Effect } from 'effect'
import type { Article, NewArticle } from '../../../modules/articles'
import { Articles } from '../../../modules/articles/services/articles'

const articles = accessors(Articles)

/** `/api/articles`: `Articles` answers serialized articles. */
export default class extends CollectionView({
  name: ['article', 'articles'],
  serialize: (article: Article) => article,
  /**
   * Articles filtered by tag, author, favoriting user and published days (`since`, `until`: `YYYY-MM-DD`, both included),
   * newest first; a non-numeric `limit` or `offset`, or a malformed day, is 422.
   */
  list: ({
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
  }) => Effect.map(articles.list(query), (page) => ({ rows: page.articles, count: page.articlesCount })),
  /** Publishes an article by the signed-in viewer: 201 with the article. */
  create: ({ body }: { readonly body: NewArticle }) => articles.create(body),
}) {}
