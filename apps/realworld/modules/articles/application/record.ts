import { Effect } from 'effect'
import { Article, type ArticleList } from '../domain/record'

/** `fetch`, a list's load, pushing its articles when it succeeds, except those written after it started. */
export const loadArticles = <E, R>(fetch: Effect.Effect<ArticleList, E, R>) => Article.load(fetch, (l) => l.articles)

/** The Article record of `loaded`, the page's Loader article: pushed on the page's entry, read from the map. */
export const useArticle = (loaded: Article) => Effect.andThen(Article.enter(loaded, [loaded]), Article.use(loaded))
