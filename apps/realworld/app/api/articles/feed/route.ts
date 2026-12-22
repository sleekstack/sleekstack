import { CollectionController } from '@sleekstack/start'
import type { Article } from '../../../../modules/articles'
import { Articles } from '../../../../modules/articles/services/articles'

/** `/api/articles/feed`. A static route, so never an article's slug. */
export default class extends CollectionController({
  name: ['article', 'articles'],
  dependencies: { articles: Articles },
  serializer: (article: Article) => article,
}) {
  /** Articles by the authors the signed-in viewer follows, newest first. */
  *list({ query }: { readonly query: { readonly limit?: string; readonly offset?: string } }) {
    const page = yield* this.articles.feed(query)
    return { rows: page.articles, count: page.articlesCount }
  }
}
