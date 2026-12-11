import { after, type RpcWrap } from '@sleekstack/start'
import { Effect, type Schema } from 'effect'
import type { Forbidden, NotFound, Unauthorized, ValidationError } from '../errors'
import type { Article, ArticleList, ArticleQuery, NewArticle, Page, UpdateArticle } from '../modules/articles'
import type { Viewer } from '../modules/identity'
import { Articles } from '../modules/articles/services/articles'
import { discardDraft } from '../modules/articles/services/drafts'
import type { Db } from '../modules/shared/services/db'
import { asViewer } from '../modules/identity/services/session'

/**
 * Every method runs as the session cookie's viewer. A stale session cookie reads as anonymous; `Unauthorized` is for
 * one that needs a signed-in viewer.
 */
export const wrap: RpcWrap = asViewer

/** The articles `input` filters, newest first. */
export const list = (
  input: Schema.Schema.Type<typeof ArticleQuery>,
): Effect.Effect<Schema.Schema.Type<typeof ArticleList>, ValidationError | Unauthorized, Articles | Viewer> =>
  Effect.gen(function* () {
    const articles = yield* Articles
    return yield* articles.list(input)
  })

/** The articles of the authors the viewer follows, newest first. */
export const feed = (
  input: Schema.Schema.Type<typeof Page>,
): Effect.Effect<Schema.Schema.Type<typeof ArticleList>, ValidationError | Unauthorized, Articles | Viewer> =>
  Effect.gen(function* () {
    const articles = yield* Articles
    return yield* articles.feed(input)
  })

/** The article at `slug`; with `view`, one view is counted once the answer is sent, so the reader never waits for it. */
export const get = (input: {
  readonly slug: string
  readonly view?: boolean
}): Effect.Effect<Schema.Schema.Type<typeof Article>, Unauthorized | NotFound, Articles | Viewer> =>
  Effect.gen(function* () {
    const articles = yield* Articles
    const article = yield* articles.get(input.slug)
    if (input.view) yield* after(articles.recordView(input.slug))
    return article
  })

/** Writes the viewer's new article. */
export const create = (
  input: Schema.Schema.Type<typeof NewArticle>,
): Effect.Effect<Schema.Schema.Type<typeof Article>, ValidationError | Unauthorized, Articles | Db | Viewer> =>
  // The article just written is always found: a `NotFound` here is a defect.
  Effect.gen(function* () {
    const articles = yield* Articles
    const article = yield* articles.create(input)
    // Published: the new article's draft is done with.
    yield* discardDraft('')
    return article
  }).pipe(Effect.catchTag('NotFound', Effect.die))

/** Updates the given fields of the viewer's own article at `slug`. */
export const update = (input: {
  readonly slug: string
  readonly article: Schema.Schema.Type<typeof UpdateArticle>
}): Effect.Effect<
  Schema.Schema.Type<typeof Article>,
  ValidationError | Unauthorized | Forbidden | NotFound,
  Articles | Db | Viewer
> =>
  Effect.gen(function* () {
    const articles = yield* Articles
    const article = yield* articles.update(input.slug, input.article)
    yield* discardDraft(input.slug)
    return article
  })

/** Deletes the viewer's own article at `slug`. */
const remove = (input: {
  readonly slug: string
}): Effect.Effect<void, Unauthorized | Forbidden | NotFound, Articles | Viewer> =>
  Effect.gen(function* () {
    const articles = yield* Articles
    return yield* articles.delete(input.slug)
  })
export { remove as delete }

/** Favorites the article at `slug`. */
export const favorite = (input: {
  readonly slug: string
}): Effect.Effect<Schema.Schema.Type<typeof Article>, Unauthorized | NotFound, Articles | Viewer> =>
  Effect.gen(function* () {
    const articles = yield* Articles
    return yield* articles.favorite(input.slug)
  })

/** Unfavorites the article at `slug`. */
export const unfavorite = (input: {
  readonly slug: string
}): Effect.Effect<Schema.Schema.Type<typeof Article>, Unauthorized | NotFound, Articles | Viewer> =>
  Effect.gen(function* () {
    const articles = yield* Articles
    return yield* articles.unfavorite(input.slug)
  })

/** Every tag in use, sorted. */
export const tags = (): Effect.Effect<ReadonlyArray<string>, Unauthorized, Articles | Viewer> =>
  Effect.gen(function* () {
    const articles = yield* Articles
    return yield* articles.tags()
  })
