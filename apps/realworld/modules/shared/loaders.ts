import {
  type LinkProps,
  type Loader,
  type Loaders,
  loader,
  notFound,
  redirect,
  Route,
  useLoader,
} from '@sleekstack/router'
import { type Context, Effect, Schema } from 'effect'
import { ArticlesApi, CommentsApi, DraftsApi, IdentityApi, NotificationsApi } from 'virtual:sleek/rpc'
import { Article, EditorState, ArticleList, ReadingSnapshot } from '../articles'
import { Comment } from '../comments'
import { Account, avatarMode, Profile, stampLoad } from '../identity'

// The loaders that a link on another page names, apart from the pages so any page imports them without a cycle.
// The ones whose result fills records (`first`, `article`, `reading`, `profile`) carry their start time, so a
// page that reads a prefetch late is still ordered against the writes made meanwhile.

/**
 * Who is signed in, or `null`: the root layout declares it, so the server resolves it from the session cookie and sends
 * it with the page, and the hydrating browser renders the same header. A bad session reads as signed out.
 */
export const viewer = loader(
  'viewer',
  Schema.NullOr(Account),
  Effect.flatMap(IdentityApi, (api) => api.current()).pipe(Effect.catchTag('Unauthorized', () => Effect.succeed(null))),
)

/**
 * How many of the viewer's notifications are unread, for the header's bell: 0 when signed out. It asks on its own
 * rather than reading `viewer`, so a link's prefetch of both settles both.
 */
export const unread = loader(
  'unread',
  Schema.Number,
  Effect.flatMap(NotificationsApi, (api) => api.unread()).pipe(
    Effect.catchTag('Unauthorized', () => Effect.succeed(0)),
  ),
)

/** The signed-in user, for a page only they may see: anyone else is sent to `/login`. */
export const signedIn = loader(
  'signedIn',
  Account,
  Effect.flatMap(useLoader(viewer), (user) => (user ? Effect.succeed(user) : redirect('/login'))),
)

/** The signed-in user's own articles, newest first, every one, for the table on their settings page. */
export const myArticles = loader(
  'myArticles',
  ArticleList,
  Effect.flatMap(Effect.zip(ArticlesApi, useLoader(signedIn)), ([api, user]) => {
    // shortcut: one call per 100 articles, all held by the table; page the table on the server once authors have thousands.
    type Listed = ReturnType<typeof api.list>
    const from = (got: ArticleList['articles']): Effect.Effect<ArticleList, Effect.Error<Listed>> =>
      Effect.flatMap(api.list({ author: user.username, limit: 100, offset: got.length }), (page) => {
        const articles = [...got, ...page.articles]
        return page.articles.length === 0 || articles.length >= page.articlesCount
          ? Effect.succeed({ articles, articlesCount: page.articlesCount })
          : from(articles)
      })
    return from([])
  }),
)

/** A target route's loaders (its layouts' and its own) for a page-body `Link`, so hover and focus prefetch them. */
export type RouteLoaders = LinkProps<
  IdentityApi | ArticlesApi | CommentsApi | DraftsApi | NotificationsApi | Route | Loaders
>['loaders']

export const PAGE_SIZE = 10

/** A page of a list; `since` and `until` narrow it to the days published between (only the global list reads them). */
interface Paging {
  readonly limit: number
  readonly offset: number
  readonly since?: string
  readonly until?: string
}

/** How a list call fails: the list and feed functions share their errors. */
type ListFailure = Effect.Error<ReturnType<(typeof ArticlesApi)['Service']['list']>>
type Query = (paging: Paging) => Effect.Effect<ArticleList, ListFailure, ArticlesApi | Route>

/** A list of articles: its first page as a loader (server-rendered), any page by `query`. */
export interface ArticleSource {
  readonly first: Loader<ArticleList, typeof ArticleList.Encoded, ListFailure, ArticlesApi | Route>
  readonly query: Query
}

export const articleSource = (key: string, query: Query): ArticleSource => ({
  first: loader(key, ArticleList, stampLoad(query({ limit: PAGE_SIZE, offset: 0 }))),
  query,
})

// The article and editor routes both name the article `:slug`.
const slug = Effect.map(Route, (m) => m.params['slug']!)

/** Read-only preparation and editor data. */
export const article = loader(
  'article',
  Article,
  stampLoad(
    Effect.flatMap(Effect.zip(ArticlesApi, slug), ([api, slug]) => api.get({ slug })).pipe(
      Effect.catchTag('NotFound', notFound),
    ),
  ),
)

/** Only reading Pages declare this Loader. Never include it in a Link's preparation list. */
export const reading = loader(
  'reading',
  ReadingSnapshot,
  stampLoad(
    Effect.flatMap(Effect.zip(ArticlesApi, slug), ([api, slug]) => api.readArticle({ slug })).pipe(
      Effect.catchTag('NotFound', notFound),
    ),
  ),
)

/** The article's comments, newest first. */
export const comments = loader(
  'comments',
  Schema.Array(Comment),
  Effect.flatMap(Effect.zip(CommentsApi, slug), ([api, s]) => api.list({ slug: s })).pipe(
    Effect.catchTag('NotFound', notFound),
  ),
)

// Both profile routes name the user `:username`.
const username = Effect.map(Route, (m) => m.params['username']!)

/** The profile the route names; an unknown user is the 404 page. */
export const profile = loader(
  'profile',
  Profile,
  stampLoad(
    Effect.flatMap(Effect.zip(IdentityApi, username), ([api, name]) => api.profile({ username: name })).pipe(
      Effect.catchTag('NotFound', notFound),
    ),
  ),
)

export const authoredArticles = articleSource('authoredArticles', (paging) =>
  Effect.flatMap(Effect.zip(ArticlesApi, username), ([api, author]) => api.list({ ...paging, author })),
)
export const favoritedArticles = articleSource('favoritedArticles', (paging) =>
  Effect.flatMap(Effect.zip(ArticlesApi, username), ([api, favorited]) => api.list({ ...paging, favorited })),
)

const articleHref = (slug: string) => `/article/${encodeURIComponent(slug)}`

/** The article to edit: only its author may; anyone else is sent to the article. */
export const editable = loader(
  'editable',
  Article,
  Effect.flatMap(Effect.zip(useLoader(signedIn), useLoader(article)), ([user, a]) =>
    a.author.username === user.username ? Effect.succeed(a) : redirect(articleHref(a.slug)),
  ),
)

/** The viewer's saved draft for the editor the route names: the edited article's (`:slug`), else a new article's. */
export const savedDraft = loader(
  'savedDraft',
  EditorState,
  Effect.flatMap(Effect.zip(DraftsApi, Route), ([api, m]) => api.get({ target: m.params['slug'] ?? '' })),
)

// Each linked route's loaders as its route file and layouts declare them, for hover and focus prefetch.
export const rootLoaders = [viewer, unread, avatarMode] as const
export const articleLoaders: RouteLoaders = [...rootLoaders, article, comments]
export const profileLoaders: RouteLoaders = [...rootLoaders, profile, authoredArticles.first]
export const favoritesLoaders: RouteLoaders = [...rootLoaders, profile, favoritedArticles.first]
export const editLoaders: RouteLoaders = [...rootLoaders, signedIn, article, editable, savedDraft]
export const authLoaders: RouteLoaders = rootLoaders
export const settingsLoaders: RouteLoaders = [...rootLoaders, signedIn, myArticles]
