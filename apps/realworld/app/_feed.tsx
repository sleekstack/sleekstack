/** @jsxImportSource @sleekstack/ui */
import { Route, useLoader } from '@sleekstack/router'
import { Atom } from '@sleekstack/core'
import { type Store, useAtomValue, useEffect, useLocal, useRef, useSetAtom } from '@sleekstack/ui'
import { useWindowVirtualizer } from '@sleekstack/virtual'
import { Effect } from 'effect'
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

type Status = 'idle' | 'loading'

// The pages fetched in the browser for one published range (`key`), and the count the server gave for it.
interface Loaded {
  readonly key: string
  readonly more: ReadonlyArray<Article>
  readonly total: number | null
}

const OPEN = '..'

// In the app Store, so Back to the feed shows the pages it had and its scroll position is still there.
const loadedAtom = Atom.keepAlive(Atom.make<Loaded>({ key: OPEN, more: [], total: null }))

/**
 * A list that loads its next page when its last article comes into view, rendering only the previews near the
 * window. With `published` open, the first page is the route's loader (server-rendered); the pages after it are
 * fetched in the browser and kept in the app Store, so Back finds them. A narrower `published` starts the list again from its first
 * page, fetched in the browser. Each preview shows its article's record, which a loaded page pushes.
 */
export const InfiniteFeed = function* ({ source, published }: { source: ArticleSource; published: Published }) {
  const api = yield* ArticlesApi
  const services = yield* Effect.context<ArticlesApi | Route>()
  const runtime = yield* Effect.context<Store>()
  const user = yield* Effect.orElseSucceed(useLoader(viewer), () => null)
  const first = yield* Effect.result(useLoader(source.first))
  const stale = yield* useStaleArticleLists()
  const { t } = yield* shell.use
  const loaded = yield* useAtomValue(loadedAtom)
  const setLoaded = yield* useSetAtom(loadedAtom)
  const [status, setStatus] = yield* useLocal<Status>('idle')
  // The range whose last page failed: it waits for Try again, while another range loads.
  const [failed, setFailed] = yield* useLocal<string | null>(null)
  const list = yield* useRef<HTMLDivElement>(null)
  // The range shown now, which an answer for an older range must not fill.
  const key = `${published.since ?? ''}${OPEN}${published.until ?? ''}`
  const wanted = yield* useRef<string>(null)
  wanted.current = key
  if (first._tag === 'Success') yield* enter(first.success, first.success.articles)
  const own = loaded.key === key ? loaded : { key, more: [], total: null }
  const head = key === OPEN && first._tag === 'Success' ? first.success.articles : []
  // The kept pages after a fresh first page: an article published since moves the first page's last ones into them.
  const fresh = new Set(head.map((a) => a.slug))
  const articles = [...head, ...own.more.filter((a) => !fresh.has(a.slug))]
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
  const total = key !== OPEN ? own.total : first._tag === 'Success' ? first.success.articlesCount : 0
  yield* useEffect(() => {
    if (
      status !== 'idle' ||
      failed === key ||
      (total !== null && (articles.length >= total || last < articles.length - 1))
    )
      return
    setStatus('loading')
    const paging = { ...published, limit: PAGE_SIZE, offset: articles.length }
    const page = loadArticles(Effect.provide(source.query(paging), services))
    Effect.runForkWith(runtime)(
      Effect.match(page, {
        onFailure: () => {
          setFailed(key)
          setStatus('idle')
        },
        onSuccess: (answer) => {
          if (wanted.current !== key) return setStatus('idle')
          // A page shifts when an article is published meanwhile: skip the ones already listed.
          const listed = new Set(articles.map((a) => a.slug))
          // One page loads at a time, so `own` is still this range's pages.
          setLoaded({
            key,
            more: [...own.more, ...answer.articles.filter((a) => !listed.has(a.slug))],
            total: answer.articlesCount,
          })
          if (answer.articles.length === 0 && answer.articlesCount > articles.length) setFailed(key)
          setStatus('idle')
        },
      }),
    )
  }, [last, articles.length, status, key, failed])
  if (first._tag === 'Failure') return <div class="article-preview">{t('articlesFailed')}</div>
  const toggle: Toggle | null = user
    ? (a) =>
        (a.favorited ? api.unfavorite({ slug: a.slug }) : api.favorite({ slug: a.slug })).pipe(
          Effect.tap(() => Effect.sync(stale)),
        )
    : null
  const links = { table, ...previewTargets }
  const retry = (
    <div class="article-preview">
      {t('articlesFailed')}{' '}
      <button class="btn btn-sm btn-outline-primary" type="button" onClick={() => setFailed(null)}>
        {t('tryAgain')}
      </button>
    </div>
  )
  if (articles.length === 0) {
    if (failed === key) return retry
    return total === null || status === 'loading' ? (
      <div class="article-preview">{t('loadingArticles')}</div>
    ) : (
      <ArticlePreviews articles={[]} toggle={toggle} links={links} />
    )
  }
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
      {failed === key && retry}
    </>
  )
}
