import { accessors, CollectionView } from '@sleekstack/start'
import { Effect } from 'effect'
import type { Article } from '../../../../modules/articles'
import { Articles } from '../../../../modules/articles/services/articles'

const articles = accessors(Articles)

/** `/api/articles/feed`. A static route, so never an article's slug. */
export default class extends CollectionView({
  name: ['article', 'articles'],
  serialize: (article: Article) => article,
  /** Articles by the authors the signed-in viewer follows, newest first. */
  list: ({ query }: { readonly query: { readonly limit?: string; readonly offset?: string } }) =>
    Effect.map(articles.feed(query), (page) => ({ rows: page.articles, count: page.articlesCount })),
}) {}
