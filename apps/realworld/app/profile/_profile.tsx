/** @jsxImportSource @sleekstack/ui */
import { Link, useLoader } from '@sleekstack/router'
import { useAction, useFormStatus } from '@sleekstack/ui'
import { formPost } from '@sleekstack/start/client'
import { Effect } from 'effect'
import { table } from 'virtual:sleekstack/routes'
import { IdentityApi } from 'virtual:sleek/rpc'
import { Avatar, enterProfiles, type Profile, pushFollowed, useProfileRecord } from '../../modules/identity'
import {
  type ArticleSource,
  authLoaders,
  authoredArticles,
  favoritedArticles,
  favoritesLoaders,
  profile,
  profileLoaders,
  signedIn,
  settingsLoaders,
  viewer,
} from '../../modules/shared/loaders'
import { ArticleFeed } from '../_home'
import { tasks } from '../_messages'
import { code } from '../_links'

const profileHref = (username: string) => `/profile/${encodeURIComponent(username)}`

/**
 * Follow or unfollow `user`, a Profile record; the server's answer is pushed into the map, so every view of the record
 * shows it. A signed-out viewer gets a link to `/login`.
 */
const Follow = function* ({ user, signedIn }: { user: Profile; signedIn: boolean }) {
  const api = yield* IdentityApi
  const { t } = yield* tasks.use
  const [result, run] = yield* useAction(() =>
    Effect.flatMap((user.following ? api.unfollow : api.follow)({ username: user.username }), pushFollowed),
  )
  const { pending } = yield* useFormStatus(result)
  const style = `btn btn-sm action-btn ${user.following ? 'btn-secondary' : 'btn-outline-secondary'}`
  const label = (
    <>
      <i class="ion-plus-round"></i>{' '}
      {t(user.following ? 'article.unfollow' : 'article.follow', { name: user.username })}
    </>
  )
  if (!signedIn)
    return (
      <Link table={table} loaders={authLoaders} code={code('/login')} class={style} href="/login">
        {label}
      </Link>
    )
  return (
    <form class="follow" action={run}>
      <input type="hidden" name="username" value={user.username} />
      <button
        class={style}
        type="submit"
        disabled={pending}
        {...formPost(IdentityApi, user.following ? 'unfollow' : 'follow')}
      >
        {label}
      </button>
    </form>
  )
}

/** Follow or unfollow `user`, the Profile record, or a link to `/login` for a signed-out viewer. */
export const FollowButton = (props: { user: Profile; signedIn: boolean }) => <Follow {...props} />

const ProfileView = function* ({ favorites }: { favorites: boolean }) {
  const shown = yield* Effect.result(useLoader(profile))
  const me = yield* Effect.orElseSucceed(useLoader(viewer), () => null)
  if (shown._tag === 'Failure') return <div class="container page">The profile could not be loaded: try again.</div>
  yield* enterProfiles(shown.success, [shown.success])
  const user = yield* useProfileRecord(shown.success)
  const source: ArticleSource = favorites ? favoritedArticles : authoredArticles
  return (
    <div class="profile-page">
      <div class="user-info">
        <div class="container">
          <div class="row">
            <div class="col-xs-12 col-md-10 offset-md-1">
              {user.image && <Avatar username={user.username} src={user.image} class="user-img" size={100} />}
              <h4>{user.username}</h4>
              {user.bio && <p>{user.bio}</p>}
              {me?.username === user.username ? (
                <Link
                  table={table}
                  loaders={settingsLoaders}
                  code={code('/(guarded)/settings')}
                  class="btn btn-sm btn-outline-secondary action-btn"
                  href="/settings"
                >
                  <i class="ion-gear-a"></i> Edit Profile Settings
                </Link>
              ) : (
                <FollowButton user={user} signedIn={me !== null} />
              )}
            </div>
          </div>
        </div>
      </div>
      <div class="container">
        <div class="row">
          <div class="col-xs-12 col-md-10 offset-md-1">
            <div class="articles-toggle">
              <ul class="nav nav-pills outline-active">
                <li class="nav-item">
                  <Link
                    table={table}
                    loaders={profileLoaders}
                    code={code('/profile/[username]')}
                    class={favorites ? 'nav-link' : 'nav-link active'}
                    href={profileHref(user.username)}
                  >
                    My Articles
                  </Link>
                </li>
                <li class="nav-item">
                  <Link
                    table={table}
                    loaders={favoritesLoaders}
                    code={code('/profile/[username]/favorites')}
                    class={favorites ? 'nav-link active' : 'nav-link'}
                    href={`${profileHref(user.username)}/favorites`}
                  >
                    Favorited Articles
                  </Link>
                </li>
              </ul>
            </div>
            <ArticleFeed source={source} />
          </div>
        </div>
      </div>
    </div>
  )
}

export const ProfilePage = () => <ProfileView favorites={false} />

export const FavoritesPage = () => <ProfileView favorites />
