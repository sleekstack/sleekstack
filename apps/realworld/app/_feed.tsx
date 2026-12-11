/** @jsxImportSource @sleekstack/ui */
import { Route, useLoader } from '@sleekstack/router'
import { type Store, useEffect, useLocal, useRef } from '@sleekstack/ui'
import { useWindowVirtualizer } from '@sleekstack/virtual'
import { Effect, Runtime } from 'effect'
import {
  type Article,
  ArticlePreview,
  ArticlePreviews,
  enter,
  loadArticles,
  type Toggle,
  useStaleArticleLists,
} from '../modules/articles'
import { ArticlesApi } from 'virtual:sleek/rpc'
import { table } from 'virtual:sleekstack/routes'
import { type ArticleSource, PAGE_SIZE, viewer } from '../modules/shared/loaders'
import { previewTargets } from './_links'
import { shell } from './_messages'
import type { Published } from './_published'

// A preview's height until it is measured: the rows not yet shown are laid out at this.
const ESTIMATE = 170
// Taller than most windows: the server renders this much of the list, and so does the first browser run.
const FIRST_RECT = { width: 0, height: 1600 }

type Status = 'idle' | 'loading' | 'failed'

// The pages fetched in the browser for one published range (`key`), and the count the server gave for it.
interface Loaded {
  readonly key: string
  readonly more: ReadonlyArray<Article>
  readonly total: number | null
}

const OPEN = '..'

/**
 * A list that loads its next page when its last article comes into view, rendering only the previews near the
 * window. With `published` open, the first page is the route's loader (server-rendered); the pages after it are
 * fetched in the browser and kept while the page is open. A narrower `published` starts the list again from its first
 * page, fetched in the browser. Each preview shows its article's record, which a loaded page pushes.
 */
export const InfiniteFeed = function* ({ source, published }: { source: ArticleSource; published: Published }) {
  const api = yield* ArticlesApi
  const services = yield* Effect.context<ArticlesApi | Route>()
  const runtime = yield* Effect.runtime<Store>()
  const user = yield* Effect.orElseSucceed(useLoader(viewer), () => null)
  const first = yield* Effect.either(useLoader(source.first))
  const stale = yield* useStaleArticleLists()
  const { t } = yield* shell.use
  const [loaded, setLoaded] = yield* useLocal<Loaded>({ key: OPEN, more: [], total: null })
  const [status, setStatus] = yield* useLocal<Status>('idle')
  const list = yield* useRef<HTMLDivElement>(null)
  // The range shown now, which an answer for an older range must not fill.
  const key = `${published.since ?? ''}${OPEN}${published.until ?? ''}`
  const wanted = yield* useRef<string>(null)
  wanted.current = key
  if (first._tag === 'Right') yield* enter(first.right, first.right.articles)
  const own = loaded.key === key ? loaded : { key, more: [], total: null }
  const head = key === OPEN && first._tag === 'Right' ? first.right.articles : []
  const articles = [...head, ...own.more]
  const virtualizer = yield* useWindowVirtualizer(
    {
      count: articles.length,
      estimateSize: () => ESTIMATE,
      overscan: 3,
      initialRect: FIRST_RECT,
      getItemKey: (i) => articles[i]!.slug,
    },
    list,
  )
  const rows = virtualizer.getVirtualItems()
  const last = rows.at(-1)?.index ?? -1
  // `null` until the range's first page is answered.
  const total = key !== OPEN ? own.total : first._tag === 'Right' ? first.right.articlesCount : 0
  yield* useEffect(() => {
    if (status !== 'idle' || (total !== null && (articles.length >= total || last < articles.length - 1))) return
    setStatus('loading')
    const paging = { ...published, limit: PAGE_SIZE, offset: articles.length }
    const page = loadArticles(Effect.provide(source.query(paging), services))
    Runtime.runFork(runtime)(
      Effect.match(page, {
        onFailure: () => setStatus('failed'),
        onSuccess: (answer) => {
          if (wanted.current !== key) return setStatus('idle')
          // A page shifts when an article is published meanwhile: skip the ones already listed.
          const listed = new Set(articles.map((a) => a.slug))
          setLoaded((l) => ({
            key,
            more: [...(l.key === key ? l.more : []), ...answer.articles.filter((a) => !listed.has(a.slug))],
            total: answer.articlesCount,
          }))
          setStatus(answer.articles.length === 0 && answer.articlesCount > articles.length ? 'failed' : 'idle')
        },
      }),
    )
  }, [last, articles.length, status, key])
  if (first._tag === 'Left') return <div class="article-preview">{t('articlesFailed')}</div>
  const toggle: Toggle | null = user
    ? (a) => (a.favorited ? api.unfavorite({ slug: a.slug }) : api.favorite({ slug: a.slug })).pipe(Effect.tap(stale))
    : null
  const links = { table, ...previewTargets }
  if (articles.length === 0)
    return total === null || status === 'loading' ? (
      <div class="article-preview">{t('loadingArticles')}</div>
    ) : (
      <ArticlePreviews articles={[]} toggle={toggle} links={links} />
    )
  const margin = virtualizer.options.scrollMargin
  const top = (rows[0]?.start ?? margin) - margin
  const bottom = virtualizer.getTotalSize() - ((rows.at(-1)?.end ?? margin) - margin)
  return (
    <>
      <div ref={list} class="infinite-feed" style={`padding-top: ${top}px; padding-bottom: ${bottom}px`}>
        {rows.map((row) => (
          <div key={String(row.key)} data-index={String(row.index)}>
            <ArticlePreview article={articles[row.index]!} toggle={toggle} links={links} />
          </div>
        ))}
      </div>
      {status === 'loading' && <div class="article-preview">{t('loadingArticles')}</div>}
      {status === 'failed' && <div class="article-preview">{t('articlesFailed')}</div>}
    </>
  )
}
