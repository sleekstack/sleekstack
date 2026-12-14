/** @jsxImportSource @sleekstack/ui */
import { Link, type LinkProps, type RouteTable } from '@sleekstack/router'
import { useAction, useAtomValue, useDerivedAtom, useFormStatus, useOptimistic } from '@sleekstack/ui'
import { Effect, Option } from 'effect'
import { pushWritten, useArticleRecord } from '../application/record'
import type { Article } from '../domain/model'
import { ArticleRecord } from '../domain/record'
import { Avatar } from '../../identity'
import { previewMessages } from './messages'

/** Favorites or unfavorites `article` on the server, and returns it as the viewer now sees it. */
export type Toggle = (article: Article) => Effect.Effect<Article, unknown>

// A target route's loaders. `any`: their services are the app's (the router provides them), unnamed in this module.
type Loaders = LinkProps<any>['loaders']

/** A target route's loaders and, optionally, its page code, both prefetched on hover and focus. */
interface Target {
  readonly loaders: Loaders
  readonly code?: () => Promise<unknown>
}

/** Where a preview links, from the page (this module knows no routes): the route table and each target route. */
interface PreviewLinks {
  readonly table: RouteTable
  readonly article: Target
  readonly profile: Target
  readonly login: Target
}

const profileHref = (username: string) => `/profile/${encodeURIComponent(username)}`

/** A date as "January 20, 2026", the same on the server and in any browser time zone. */
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

const favorited = (a: Article, on: boolean): Article => ({
  ...a,
  favorited: on,
  favoritesCount: a.favoritesCount + (on ? 1 : -1),
})

/**
 * The heart button: the new count shows at once and rolls back when the server refuses; the server's answer is pushed
 * into the map. A signed-out viewer gets a link to `/login` instead.
 */
const Favorite = function* ({
  article,
  toggle,
  links,
}: {
  article: Article
  toggle: Toggle | null
  links: PreviewLinks
}) {
  const [result, run] = yield* useAction(() =>
    optimistic(!current.favorited, Effect.tap(toggle!(current), pushWritten)),
  )
  // The article's record, where this toggle's answer and every other view's land; else the one the page loaded.
  const confirmed = yield* useDerivedAtom((get) =>
    Option.getOrElse(get(ArticleRecord.atom(article.slug)), (): Article => article),
  )
  const [shown, optimistic] = yield* useOptimistic(confirmed, favorited)
  const current = yield* useAtomValue(confirmed)
  const view = yield* useAtomValue(shown)
  const { pending } = yield* useFormStatus(result)
  const style = `btn btn-sm pull-xs-right ${view.favorited ? 'btn-primary' : 'btn-outline-primary'}`
  const { t, number } = yield* previewMessages.use
  const action = t(view.favorited ? 'unfavorite' : 'favorite', { count: view.favoritesCount })
  const label = (
    <>
      <i class="ion-heart"></i> {number(view.favoritesCount)}
    </>
  )
  if (!toggle)
    return (
      <Link table={links.table} {...links.login} aria-label={action} class={style} href="/login">
        {label}
      </Link>
    )
  return (
    <form class="favorite" action={run}>
      <button aria-label={action} class={style} type="submit" disabled={pending}>
        {label}
      </button>
    </form>
  )
}

/** The heart button with its count; `toggle` is `null` for a signed-out viewer, who gets a link to `/login`. */
export const FavoriteButton = (props: { article: Article; toggle: Toggle | null; links: PreviewLinks }) => (
  <Favorite {...props} />
)

/** One article's preview: its author, date, heart button, title, description and tags, from its record. */
export const ArticlePreview = function* ({
  article: listed,
  toggle,
  links,
}: {
  article: Article
  toggle: Toggle | null
  links: PreviewLinks
}) {
  const article = yield* useArticleRecord(listed)
  const t = yield* previewMessages.use
  return (
    <div class="article-preview">
      <div class="article-meta">
        <Link table={links.table} {...links.profile} href={profileHref(article.author.username)}>
          {article.author.image && <Avatar username={article.author.username} src={article.author.image} size={32} />}
        </Link>
        <div class="info">
          <Link table={links.table} {...links.profile} href={profileHref(article.author.username)} class="author">
            {article.author.username}
          </Link>
          <span class="date">{t.date(article.createdAt)}</span>
        </div>
        <FavoriteButton article={article} toggle={toggle} links={links} />
      </div>
      <Link
        table={links.table}
        {...links.article}
        href={`/article/${encodeURIComponent(article.slug)}`}
        class="preview-link"
      >
        <h1>{article.title}</h1>
        <p>{article.description}</p>
        <span>{t.t('readMore')}</span>
        <ul class="tag-list">
          {article.tagList.map((t) => (
            <li key={t} class="tag-default tag-pill tag-outline">
              {t}
            </li>
          ))}
        </ul>
      </Link>
    </div>
  )
}

const NoArticles = function* () {
  const { t } = yield* previewMessages.use
  return <div class="article-preview">{t('empty')}</div>
}

/** One page of previews, or the empty state. `toggle` is `null` for a signed-out viewer; `links` are its link targets. */
export const ArticlePreviews = ({
  articles,
  toggle,
  links,
}: {
  articles: ReadonlyArray<Article>
  toggle: Toggle | null
  links: PreviewLinks
}) =>
  articles.length === 0 ? (
    <NoArticles />
  ) : (
    <>
      {articles.map((a) => (
        <ArticlePreview key={a.slug} article={a} toggle={toggle} links={links} />
      ))}
    </>
  )

/** Numbered page links for `count` articles, `size` to a page; `page` is zero-based. Nothing for a single page. */
export const Pagination = ({
  count,
  size,
  page,
  onPick,
}: {
  count: number
  size: number
  page: number
  onPick: (page: number) => void
}) => {
  const pages = Math.ceil(count / size)
  if (pages <= 1) return <></>
  return (
    <nav>
      <ul class="pagination">
        {Array.from({ length: pages }, (_, i) => i).map((i) => (
          <li key={i} class={i === page ? 'page-item active' : 'page-item'}>
            <button type="button" class="page-link" onClick={() => onPick(i)}>
              {i + 1}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
