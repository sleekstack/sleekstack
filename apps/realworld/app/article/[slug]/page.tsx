/** @jsxImportSource @sleekstack/ui */
import { type DraftSpec, useDraft } from '@sleekstack/model'
import { Link, useLoader } from '@sleekstack/router'
import { Image, useAction, useAtomValue, useFormStatus, useLocal, useSetAtom } from '@sleekstack/ui'
import { formPost } from '@sleekstack/start/client'
import { Effect, Option, Result } from 'effect'
import { table } from 'virtual:sleekstack/routes'
import { Article, enter, FavoriteButton, markdown, type Toggle } from '../../../modules/articles'
import { ArticlesApi, CommentsApi } from 'virtual:sleek/rpc'
import { type Comment, CommentRecord, enterComments, NewComment, pushComment } from '../../../modules/comments'
import { type Account, Avatar, enterProfiles, useProfileRecord } from '../../../modules/identity'
import { ErrorList, errorsOf, postedErrors, toHome } from '../../../modules/shared/form'
import { authLoaders, comments, editLoaders, profileLoaders, reading, viewer } from '../../../modules/shared/loaders'
import { ArticleViews } from '../../_article-views'
import { code, previewTargets } from '../../_links'
import { shell, useTask } from '../../_messages'
import { FollowButton } from '../../profile/_profile'

const profileHref = (username: string) => `/profile/${encodeURIComponent(username)}`

/** The author's Edit and Delete buttons; a delete lands on `/`. */
const OwnerActions = function* ({ slug }: { slug: string }) {
  const api = yield* ArticlesApi
  const { t, failure } = yield* useTask
  const [deleted, remove] = yield* useAction(() => api.delete({ slug }))
  const { pending } = yield* useFormStatus(deleted)
  const outcome = yield* useAtomValue(deleted)
  return (
    <>
      <Link
        table={table}
        loaders={editLoaders}
        code={code('/(guarded)/editor/[slug]')}
        class="btn btn-sm btn-outline-secondary"
        href={`/editor/${encodeURIComponent(slug)}`}
      >
        <i class="ion-edit"></i> {t('article.edit')}
      </Link>{' '}
      <form class="delete-article" style="display: inline" action={toHome(deleted, remove)}>
        <button class="btn btn-sm btn-outline-danger" type="submit" disabled={pending}>
          <i class="ion-trash-a"></i> {t('article.delete')}
        </button>
      </form>
      <ErrorList errors={errorsOf(outcome, failure)} />
    </>
  )
}

/** The author row, the author read from their Profile record: Edit and Delete for the author, Follow and Favorite for anyone else. */
const ArticleMeta = function* ({ article, me }: { article: Article; me: Account | null }) {
  const api = yield* ArticlesApi
  const toggle: Toggle | null = me
    ? (a) => (a.favorited ? api.unfavorite({ slug: a.slug }) : api.favorite({ slug: a.slug }))
    : null
  const author = yield* useProfileRecord(article.author)
  const { date } = yield* useTask
  return (
    <div class="article-meta">
      <Link
        table={table}
        loaders={profileLoaders}
        code={code('/profile/[username]')}
        href={profileHref(author.username)}
      >
        {author.image && <Avatar username={author.username} src={author.image} size={32} />}
      </Link>
      <div class="info">
        <Link
          table={table}
          loaders={profileLoaders}
          code={code('/profile/[username]')}
          href={profileHref(author.username)}
          class="author"
        >
          {author.username}
        </Link>
        <span class="date">{date(article.createdAt)}</span>
      </div>
      {me?.username === author.username ? (
        <OwnerActions slug={article.slug} />
      ) : (
        <>
          <FollowButton user={author} signedIn={me !== null} />
          <FavoriteButton article={article} toggle={toggle} links={{ table, ...previewTargets }} />
        </>
      )}
    </div>
  )
}

const CommentDraft = {
  schema: () => NewComment,
  create: () => ({ body: '' }),
  toDto: (d) => Effect.succeed(d),
} satisfies DraftSpec<NewComment, NewComment>

/** The new-comment form; a posted comment is pushed into the map, its id goes to `onAdded` and the form clears. */
const CommentForm = function* ({ slug, me, onAdded }: { slug: string; me: Account; onAdded: (id: string) => void }) {
  const api = yield* CommentsApi
  const draft = yield* useDraft(CommentDraft, undefined)
  const setBody = yield* useSetAtom(draft.field('body'))
  const [added, add] = yield* useAction(() =>
    Effect.flatMap(draft.toDto(), (comment) => api.add({ slug, comment })).pipe(
      Effect.flatMap(pushComment),
      Effect.tap((comment) =>
        Effect.sync(() => {
          onAdded(comment.id)
          draft.reset()
        }),
      ),
    ),
  )
  const { pending } = yield* useFormStatus(added)
  const outcome = yield* useAtomValue(added)
  const { t, failure } = yield* useTask
  const posted = yield* postedErrors(failure)
  return (
    <>
      <ErrorList
        errors={[
          ...posted,
          ...errorsOf(outcome, failure && ((key) => failure(key === 'error.body' ? 'error.comment' : key))),
        ]}
      />
      <form class="card comment-form" action={add}>
        <input type="hidden" name="slug" value={slug} />
        {/* Read-only while posting: a success clears the Draft, which would drop text typed meanwhile. */}
        <fieldset class="card-block" disabled={pending}>
          <textarea
            class="form-control"
            placeholder={t('article.comment')}
            aria-label={t('article.comment')}
            rows={3}
            name="comment[body]"
            value={draft.field('body')}
            onInput={(e) => setBody(e.currentTarget.value)}
          ></textarea>
        </fieldset>
        <div class="card-footer">
          {me.image && <Avatar username={me.username} src={me.image} class="comment-author-img" size={20} />}
          <button class="btn btn-sm btn-primary" type="submit" disabled={pending} {...formPost(CommentsApi, 'add')}>
            {t('article.post')}
          </button>
        </div>
      </form>
    </>
  )
}

/** The comment `id`, read from its record; its author gets a delete button. A delete evicts it, and it shows nothing. */
const CommentCard = function* ({ slug, id, me }: { slug: string; id: string; me: Account | null }) {
  const api = yield* CommentsApi
  const [deleted, remove] = yield* useAction(() =>
    Effect.andThen(api.delete({ slug, id: Number(id) }), CommentRecord.evict(id)),
  )
  const { pending } = yield* useFormStatus(deleted)
  const outcome = yield* useAtomValue(deleted)
  const { t, date, failure } = yield* useTask
  const held = yield* useAtomValue(CommentRecord.atom(id))
  if (Option.isNone(held)) return <></>
  const comment = held.value
  const { author } = comment
  return (
    <div class="card">
      <div class="card-block">
        <p class="card-text">{comment.body}</p>
      </div>
      <div class="card-footer">
        <Link
          table={table}
          loaders={profileLoaders}
          code={code('/profile/[username]')}
          href={profileHref(author.username)}
          class="comment-author"
        >
          {author.image && (
            <Avatar username={author.username} src={author.image} class="comment-author-img" size={20} />
          )}
        </Link>{' '}
        <Link
          table={table}
          loaders={profileLoaders}
          code={code('/profile/[username]')}
          href={profileHref(author.username)}
          class="comment-author"
        >
          {author.username}
        </Link>
        <span class="date-posted">{date(comment.createdAt)}</span>
        {me?.username === author.username && (
          <form class="mod-options" action={remove}>
            <button type="submit" class="btn btn-sm btn-link" disabled={pending} aria-label={t('article.remove')}>
              <i class="ion-trash-a"></i>
            </button>
          </form>
        )}
      </div>
      <ErrorList errors={errorsOf(outcome, failure)} />
    </div>
  )
}

/** The ids of comments posted since the loader's list, newest first: `base` is that list, so a reloaded list drops them. */
interface Posted {
  readonly base: ReadonlyArray<Comment>
  readonly ids: ReadonlyArray<string>
}

/** The comment form (or a sign-in prompt) and `listed`, the loader's comments, newest first: each from its record. */
const Comments = function* ({
  slug,
  me,
  listed,
}: {
  slug: string
  me: Account | null
  listed: Result.Result<ReadonlyArray<Comment>, unknown>
}) {
  const [posted, setPosted] = yield* useLocal<Posted | null>(null)
  const { t } = yield* useTask
  const header = yield* shell.use
  if (listed._tag === 'Failure') return <div>{t('article.commentsFailed')}</div>
  const base = listed.success
  yield* enterComments(base)
  const postedIds = (p: Posted | null) => (p?.base === base ? p.ids : [])
  const ids = [...postedIds(posted), ...base.map((c) => String(c.id))]
  return (
    <>
      {me ? (
        <CommentForm slug={slug} me={me} onAdded={(id) => setPosted((p) => ({ base, ids: [id, ...postedIds(p)] }))} />
      ) : (
        <p>
          <Link table={table} loaders={authLoaders} code={code('/login')} href="/login">
            {header.t('signIn')}
          </Link>{' '}
          {t('article.or')}{' '}
          <Link table={table} loaders={authLoaders} code={code('/register')} href="/register">
            {t('article.register')}
          </Link>
          {t('article.prompt')}
        </p>
      )}
      {ids.length === 0 && <p>{t('article.empty')}</p>}
      {ids.map((id) => (
        <CommentCard key={id} slug={slug} id={id} me={me} />
      ))}
    </>
  )
}

const cover = (src: string, { width, height }: NonNullable<Article['coverDimensions']>) => {
  const slot = Math.min(800, width)
  return (
    <Image
      src={src}
      alt=""
      width={width}
      height={height}
      priority
      responsive={{
        widths: [400, 800],
        sizes: `(max-width: ${slot + 32}px) calc(100vw - 32px), ${slot}px`,
        url: (src, width, format) => {
          const url = new URL(src, 'https://conduit.invalid')
          url.searchParams.set('w', String(width))
          url.searchParams.set('format', format)
          return url.pathname + url.search
        },
      }}
      style={`display:block;width:min(calc(100vw - 32px), ${slot}px);height:auto;margin:0 auto 1rem`}
    />
  )
}

const ArticleView = function* () {
  // A failed load renders this folder's error file, which can try again.
  const snapshot = yield* useLoader(reading)
  const a = snapshot.article
  const me = yield* Effect.orElseSucceed(useLoader(viewer), () => null)
  yield* enter(snapshot, [a])
  const listed = yield* Effect.result(useLoader(comments))
  // The byline's and the comments' authors in one entry: the article's load orders them against follows.
  const commenters = Result.getOrElse(listed, () => []).map((c) => c.author)
  yield* enterProfiles(snapshot, [a.author, ...commenters])
  return (
    <div class="article-page">
      <div class="banner">
        <div class="container">
          <h1>{a.title}</h1>
          <ArticleMeta article={a} me={me} />
          <ArticleViews snapshot={snapshot} />
        </div>
      </div>
      {a.coverUrl && a.coverDimensions && cover(a.coverUrl, a.coverDimensions)}
      <div class="container page">
        <div class="row article-content">
          <div class="col-md-12">

            {markdown(a.body)}
            <ul class="tag-list">
              {a.tagList.map((t) => (
                <li key={t} class="tag-default tag-pill tag-outline">
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <hr />
        <div class="row">
          <div class="col-xs-12 col-md-8 offset-md-2">
            <Comments slug={a.slug} me={me} listed={listed} />
          </div>
        </div>
      </div>
    </div>
  )
}

export default ArticleView

export const loaders = [reading, comments]

export { metadata } from './_metadata'
