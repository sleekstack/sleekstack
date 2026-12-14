/** @jsxImportSource @sleekstack/ui */
import { Atom } from '@sleekstack/core'
import { Base, Link, loader, Locale, type MetadataExport, Route, useLoader } from '@sleekstack/router'
import { useDebouncer } from '@sleekstack/pacer'
import { type Child, useAtomValue, useLocal, useSetAtom } from '@sleekstack/ui'
import { Effect, Schema } from 'effect'
import { ArticlePreviews, Pagination, type Toggle, useArticleList, useStaleArticleLists } from '../modules/articles'
import { ArticlesApi } from 'virtual:sleek/rpc'
import { table } from 'virtual:sleekstack/routes'
import {
  type ArticleSource,
  articleSource,
  PAGE_SIZE,
  rootLoaders,
  type RouteLoaders,
  signedIn,
  viewer,
} from '../modules/shared/loaders'
import { InfiniteFeed } from './_feed'
import { type Published, PublishedRange, publishedOf, searchOf } from './_published'
import { code, previewTargets } from './_links'
import { shell } from './_messages'
import { siteUrl } from '../modules/shared/site'

export const feedMetadata: MetadataExport<unknown, unknown> = Effect.gen(function* () {
  const { t } = yield* shell.use
  const { pathname, params } = yield* Route
  const base = yield* Base
  const origin = yield* siteUrl(yield* Locale)
  const href = origin + (pathname === '/' && base ? base : base + pathname)
  const tag = params['tag']
  const title = tag ? `#${tag} | ${t('globalFeed')}` : t('globalFeed')
  const description = tag ? t('tagDescription', { tag }) : t('tagline')
  return {
    title: `${title} | Conduit`,
    description,
    canonical: href,
    openGraph: { title, description, type: 'website', url: href },
  }
})

/**
 * The page a list shows, for the path it was picked on: another path reads page 0, so the page resets when the route
 * changes. Client state only (loaders see the pathname, not a query string): the server always renders page 0.
 */
const pageAtom = Atom.make({ path: '', page: 0 })

const LoadFailed = function* () {
  const { t } = yield* shell.use
  return <div class="article-preview">{t('articlesFailed')}</div>
}

/**
 * A list's previews with its page links, through the query cache: the first page is seeded from the route's loader
 * (server-rendered, hydrated with no call); a picked page is fetched when first shown. A favorite marks every list
 * stale, so returning to a page shows the server's current state. A page being fetched shows "Loading", never its
 * stale previews. Each preview shows its article's record, which the list pushes and a favorite updates.
 */
export const ArticleFeed = function* ({ source }: { source: ArticleSource }) {
  const api = yield* ArticlesApi
  const services = yield* Effect.context<ArticlesApi | Route>()
  const { pathname } = yield* Route
  const user = yield* Effect.orElseSucceed(useLoader(viewer), () => null)
  const first = yield* Effect.result(useLoader(source.first))
  const picked = yield* useAtomValue(pageAtom)
  const pick = yield* useSetAtom(pageAtom)
  const { t } = yield* shell.use
  const stale = yield* useStaleArticleLists()
  const page = picked.path === pathname ? picked.page : 0
  const list = yield* useArticleList(
    { path: pathname, page, viewer: user?.username ?? null },
    Effect.provide(source.query({ limit: PAGE_SIZE, offset: page * PAGE_SIZE }), services),
    page === 0 && first._tag === 'Success' ? first.success : undefined,
  )
  if (first._tag === 'Failure') return <LoadFailed />
  const toggle: Toggle | null = user
    ? (a) =>
        (a.favorited ? api.unfavorite({ slug: a.slug }) : api.favorite({ slug: a.slug })).pipe(
          Effect.tap(() => Effect.sync(stale)),
        )
    : null
  return (
    <>
      {list.isFetching || list.isPending ? (
        <div class="article-preview">{t('loadingArticles')}</div>
      ) : list.isError ? (
        <LoadFailed />
      ) : (
        <ArticlePreviews articles={list.data.articles} toggle={toggle} links={{ table, ...previewTargets }} />
      )}
      <Pagination
        count={first.success.articlesCount}
        size={PAGE_SIZE}
        page={page}
        onPick={(next) => pick({ path: pathname, page: next })}
      />
    </>
  )
}

export const globalArticles = articleSource('globalArticles', (paging) =>
  Effect.flatMap(ArticlesApi, (api) => api.list(paging)),
)
export const feedArticles = articleSource('feedArticles', (paging) =>
  Effect.flatMap(ArticlesApi, (api) => api.feed(paging)),
)
// The tag route names it `:tag`.
const routeTag = Effect.map(Route, (m) => m.params['tag']!)

export const tagArticles = articleSource('tagArticles', (paging) =>
  Effect.flatMap(Effect.zip(ArticlesApi, routeTag), ([api, tag]) => api.list({ ...paging, tag })),
)

/** Every tag in use, for the sidebar. */
export const popularTags = loader(
  'popularTags',
  Schema.Array(Schema.String),
  Effect.flatMap(ArticlesApi, (api) => api.tags()),
)

const tagHref = (tag: string) => `/tag/${encodeURIComponent(tag)}`

/** A feed route's loaders and page code, for its tab and tag links. */
interface FeedRoute {
  readonly loaders: RouteLoaders
  readonly code: () => Promise<unknown>
}

const globalRoute: FeedRoute = { loaders: [...rootLoaders, popularTags, globalArticles.first], code: code('/(home)') }
const feedRoute: FeedRoute = {
  loaders: [...rootLoaders, signedIn, popularTags, feedArticles.first],
  code: code('/(guarded)/feed'),
}
const tagRoute: FeedRoute = {
  loaders: [...rootLoaders, popularTags, tagArticles.first],
  code: code('/(home)/tag/[tag]'),
}

// The tag list follows the search box once typing pauses, not on every key.
const SEARCH_MS = 250

export const Sidebar = function* ({ tag }: { tag?: string }) {
  const tags = yield* Effect.result(useLoader(popularTags))
  const { t } = yield* shell.use
  const [query, setQuery] = yield* useLocal('')
  const search = yield* useDebouncer((text: string) => setQuery(text.trim().toLowerCase()), { wait: SEARCH_MS })
  return (
    <div class="sidebar">
      {tag && <p class="selected-tag">{`#${tag}`}</p>}
      <p>{t('popularTags')}</p>
      <input
        class="form-control form-control-sm tag-search"
        type="search"
        aria-label={t('searchTags')}
        placeholder={t('searchTags')}
        onInput={(e) => search.maybeExecute(e.currentTarget.value)}
      />
      {tags._tag === 'Failure' ? (
        <div>{t('tagsFailed')}</div>
      ) : (
        <div class="tag-list">
          {tags.success
            .filter((tag) => tag.toLowerCase().includes(query))
            .map((t) => (
              <Link key={t} table={table} {...tagRoute} href={tagHref(t)} class="tag-pill tag-default">
                {t}
              </Link>
            ))}
        </div>
      )}
    </div>
  )
}

type Tab = { readonly kind: 'feed' } | { readonly kind: 'global' } | { readonly kind: 'tag'; readonly tag: string }

const TabLink = ({
  href,
  to,
  active,
  children,
}: {
  href: string
  to: FeedRoute
  active: boolean
  children?: string
}) => (
  <li class="nav-item">
    <Link table={table} {...to} class={active ? 'nav-link active' : 'nav-link'} href={href}>
      {children}
    </Link>
  </li>
)

export const HomeShell = function* ({ children, sidebar }: { children?: Child; sidebar?: Child }) {
  const user = yield* Effect.orElseSucceed(useLoader(viewer), () => null)
  const { t } = yield* shell.use
  return (
    <div class="home-page">
      {!user && (
        <div class="banner">
          <div class="container">
            <h1 class="logo-font">conduit</h1>
            <p>{t('tagline')}</p>
          </div>
        </div>
      )}
      <div class="container page">
        <div class="row">
          <div class="col-md-9">{children}</div>
          <div class="col-md-3">{sidebar}</div>
        </div>
      </div>
    </div>
  )
}

const Home = function* ({ tab, source }: { tab: Tab; source: ArticleSource }) {
  const user = yield* Effect.orElseSucceed(useLoader(viewer), () => null)
  const { search } = yield* Route
  const [published, setPublished] = yield* useLocal<Published>(publishedOf(search))
  // In the URL, so a reload and Back show the same range; a replace, so picking a range adds no history step.
  const pick = (range: Published) => {
    history.replaceState(history.state, '', location.pathname + searchOf(range))
    setPublished(range)
  }
  const { t } = yield* shell.use
  return (
    <>
      <div class="feed-toggle">
        <ul class="nav nav-pills outline-active">
          {user && (
            <TabLink href="/feed" to={feedRoute} active={tab.kind === 'feed'}>
              {t('yourFeed')}
            </TabLink>
          )}
          <TabLink href="/" to={globalRoute} active={tab.kind === 'global'}>
            {t('globalFeed')}
          </TabLink>
          {tab.kind === 'tag' && (
            <TabLink href={tagHref(tab.tag)} to={tagRoute} active>
              {`#${tab.tag}`}
            </TabLink>
          )}
        </ul>
      </div>
      {tab.kind === 'global' ? (
        <>
          <PublishedRange value={published} onChange={pick} />
          <InfiniteFeed source={source} published={published} />
        </>
      ) : (
        <ArticleFeed source={source} />
      )}
    </>
  )
}

export const HomePage = () => <Home tab={{ kind: 'global' }} source={globalArticles} />

export const FeedPage = () => (
  <HomeShell sidebar={<Sidebar />}>
    <Home tab={{ kind: 'feed' }} source={feedArticles} />
  </HomeShell>
)

export const TagPage = function* () {
  const tag = yield* routeTag
  return <Home tab={{ kind: 'tag', tag }} source={tagArticles} />
}
