/** @jsxImportSource @sleekstack/ui */
import { type AtomStore, Result } from '@sleekstack/core'
import { Link, type Metadata, useLoader } from '@sleekstack/router'
import { type Child, Store, useAtomValue } from '@sleekstack/ui'
import { Effect, Either, Option } from 'effect'
import { table } from 'virtual:sleekstack/routes'
import { evictArticles } from '../modules/articles'
import { evictComments } from '../modules/comments'
import { type Account, Avatar, evictIdentity } from '../modules/identity'
import { liveUnread } from '../modules/shared/live'
import { unread, viewer } from '../modules/shared/loaders'
import { Footer } from './_footer'
import { shell } from './_messages'

/** Per Store, the viewer its last page showed: their username, or `null` when signed out. */
const shownViewer = new WeakMap<AtomStore, string | null>()

/**
 * Records hold what one viewer sees (`favorited`, `following`). When a page shows another viewer than the Store's last
 * page did (after a sign-in, sign-out, register or new username), every record is evicted, except that viewer's own
 * Account. Run before the page renders, after the navigation: a page that is still shown would refill from its old
 * loader data, and comments, which never fall back to the loader, would go blank.
 */
const evictForViewer = (user: Account | null) =>
  Effect.flatMap(Store, (store) => {
    const name = user?.username ?? null
    const last = shownViewer.get(store)
    shownViewer.set(store, name)
    return last === undefined || last === name
      ? Effect.void
      : Effect.all([evictArticles, evictComments, evictIdentity(name)], { discard: true })
  })

const profileHref = (username: string) => `/profile/${encodeURIComponent(username)}`

const Header = function* () {
  // A viewer the browser could not load (the network failed) shows the signed-out links; the next navigation reloads it.
  const user = yield* Effect.orElseSucceed(useLoader(viewer), () => null)
  const { t } = yield* shell.use
  // Home is the viewer's default tab: Your Feed when signed in, else the Global Feed.
  const home = user ? '/feed' : '/'
  const loadedUnread = user ? yield* Effect.orElseSucceed(useLoader(unread), () => 0) : 0
  // The server publishes the count on every change (a new notification, the inbox read), so once one has arrived it is
  // the newest.
  const live = user ? Result.value(yield* useAtomValue(liveUnread(user.username))) : Option.none<number>()
  const unreadCount = Option.getOrElse(live, () => loadedUnread)
  return (
    <nav class="navbar navbar-light">
      <div class="container">
        <Link table={table} class="navbar-brand" href={home}>
          conduit
        </Link>
        <ul class="nav navbar-nav pull-xs-right">
          <li class="nav-item">
            <Link table={table} class="nav-link" href={home}>
              {t('home')}
            </Link>
          </li>
          {user ? (
            <>
              <li class="nav-item">
                <Link table={table} class="nav-link" href="/editor">
                  <i class="ion-compose"></i> {t('newArticle')}
                </Link>
              </li>
              <li class="nav-item">
                <Link table={table} class="nav-link" href="/notifications">
                  <i class="ion-ios-bell"></i>{' '}
                  {unreadCount > 0 ? t('notificationsUnread', { count: unreadCount }) : t('notifications')}
                </Link>
              </li>
              <li class="nav-item">
                <Link table={table} class="nav-link" href="/settings">
                  <i class="ion-gear-a"></i> {t('settings')}
                </Link>
              </li>
              <li class="nav-item">
                <Link table={table} class="nav-link" href={profileHref(user.username)}>
                  {user.image && <Avatar class="user-pic" src={user.image} size={26} />}
                  {user.username}
                </Link>
              </li>
            </>
          ) : (
            <>
              <li class="nav-item">
                <Link table={table} class="nav-link" href="/login">
                  {t('signIn')}
                </Link>
              </li>
              <li class="nav-item">
                <Link table={table} class="nav-link" href="/register">
                  {t('signUp')}
                </Link>
              </li>
            </>
          )}
        </ul>
      </div>
    </nav>
  )
}

/** Every page inside the header (which reads `viewer` and `unread`, so this layout declares them) and the footer. */
export default function* Layout({ children }: { children?: Child }) {
  // A viewer the browser could not load leaves the records as they are.
  const user = yield* Effect.either(useLoader(viewer))
  if (Either.isRight(user)) yield* evictForViewer(user.right)
  return (
    <>
      <Header />
      {children}
      <Footer />
    </>
  )
}

export const loaders = [viewer, unread]

/** Every page's title and description, until a page sets its own. */
export const metadata: Metadata = { title: 'Conduit', description: 'A place to share your knowledge.' }
