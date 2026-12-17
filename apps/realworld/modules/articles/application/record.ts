import { Effect } from 'effect'
import { Article, type ArticleList } from '../domain/record'

/** Pushes the `articles` of `loaded`, a page's Loader result, once per Store, except one written after it started. */
export const enter = (loaded: object, articles: ReadonlyArray<Article>) => Article.enter(loaded, articles)

/** `fetch`, a list's load, pushing its articles when it succeeds, except those written after it started. */
export const loadArticles = <E, R>(fetch: Effect.Effect<ArticleList, E, R>) => Article.load(fetch, (l) => l.articles)

/** A write's answer; a rename retires the previous slug at the same tick. Later loads may reuse the old slug. */
export const pushWritten = (article: Article, previousSlug = article.slug) =>
  Article.acknowledge(article, { previous: previousSlug })

/** Retire only a slug whose delete succeeded. */
export const pushDeleted = (slug: string) => Article.retire(slug)

/** Evicts every Article record in the Store and forgets their writes, so the next entry pushes all. */
export const evictArticles = Article.evictAll()

/** The Article record of `article`'s slug, else `article` itself (never pushed, or evicted). */
export const useArticleRecord = (article: Article) => Article.use(article)

/** The Article record of `loaded`, the page's Loader article: pushed on the page's entry, read from the map. */
export const useArticle = (loaded: Article) => Effect.andThen(enter(loaded, [loaded]), useArticleRecord(loaded))
