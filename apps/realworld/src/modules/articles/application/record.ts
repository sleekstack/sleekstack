import type { AtomStore } from '@sleekstack/core'
import { Store, useAtomValue } from '@sleekstack/ui'
import { Effect, Option } from 'effect'
import type { Article, ArticleList } from '../domain/model'
import { ArticleRecord, articleWire } from '../domain/record'

// `push` carries no fetch time, so the app orders its pushes itself: each load and each acknowledged write takes a tick,
// and a load is pushed unless a write of that article was acknowledged after the load started.
let clock = 0

/**
 * Per Store: the tick of each article's last acknowledged write, of the last page entry, the loader results pushed, and
 * every slug pushed (the model evicts one id at a time, so `evictArticles` needs them).
 */
interface Order {
  entered: number
  readonly acked: Map<string, number>
  readonly pushed: WeakSet<object>
  readonly slugs: Set<string>
}
const orders = new WeakMap<AtomStore, Order>()
const orderOf = (store: AtomStore) => {
  let order = orders.get(store)
  if (!order) orders.set(store, (order = { entered: 0, acked: new Map(), pushed: new WeakSet(), slugs: new Set() }))
  return order
}

// Loaders and services decode an article with the same Schema, so a `ParseError` here is a defect.
const push = (store: AtomStore, article: Article) => {
  orderOf(store).slugs.add(article.slug)
  return Effect.orDie(ArticleRecord.push(articleWire(article)))
}

const pushLoaded = (store: AtomStore, articles: ReadonlyArray<Article>, startedAt: number) =>
  Effect.forEach(
    articles.filter((a) => (orderOf(store).acked.get(a.slug) ?? -Infinity) < startedAt),
    (a) => push(store, a),
    { discard: true },
  )

/**
 * Pushes the `articles` of `loaded`, a page's loader result, the first time the Store sees it: it replaces what the map
 * holds, since a navigation loads after the page before it was entered. A write acknowledged since that entry is kept:
 * the router does not tell when the load (a prefetch, say) started.
 */
export const enter = (loaded: object, articles: ReadonlyArray<Article>) =>
  Effect.flatMap(Store, (store) => {
    const order = orderOf(store)
    if (order.pushed.has(loaded)) return Effect.void
    order.pushed.add(loaded)
    const startedAt = order.entered
    order.entered = ++clock
    return pushLoaded(store, articles, startedAt)
  })

/** `fetch`, a list's load, pushing its articles when it succeeds, except those written after it started. */
export const loadArticles = <E, R>(fetch: Effect.Effect<ArticleList, E, R>) =>
  Effect.suspend(() => {
    const startedAt = ++clock
    return Effect.tap(fetch, (list) => Effect.flatMap(Store, (store) => pushLoaded(store, list.articles, startedAt)))
  })

/** Pushes `article`, a write's answer: no load already started replaces it. */
export const pushWritten = (article: Article) =>
  Effect.flatMap(Store, (store) => {
    orderOf(store).acked.set(article.slug, ++clock)
    return push(store, article)
  })

/** Evicts every Article record pushed into the Store and forgets their acknowledged writes, so the next entry pushes all. */
export const evictArticles = Effect.flatMap(Store, (store) => {
  const { acked, slugs } = orderOf(store)
  const evicted = [...slugs]
  acked.clear()
  slugs.clear()
  return Effect.forEach(evicted, (slug) => ArticleRecord.evict(slug), { discard: true })
})

/** The Article record of `article`'s slug, else `article` itself (never pushed, or evicted). */
export const useArticleRecord = (article: Article) =>
  Effect.map(
    useAtomValue(ArticleRecord.atom(article.slug)),
    Option.getOrElse((): Article => article),
  )

/** The Article record of `loaded`, the page's loader article: pushed on the page's entry (see `enter`), read from the map. */
export const useArticle = (loaded: Article) => Effect.zipRight(enter(loaded, [loaded]), useArticleRecord(loaded))
