import { after, type RpcWrap } from '@sleekstack/start'
import { Effect, type Schema } from 'effect'
import type { Forbidden, NotFound, Unauthorized, ValidationError } from '../errors'
import type {
  Article,
  ArticleList,
  ArticleQuery,
  DraftConflict,
  DraftRef,
  PublishArticle,
  Page,
  ReadingRequest,
  ReadingSnapshot,
  UpdateArticle,
  ViewIncrement,
} from '../modules/articles'
import type { Viewer } from '../modules/identity'
import { Articles } from '../modules/articles/services/articles'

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

/** Read an article for preparation or editing without counting a view. */
export const get = (input: {
  readonly slug: string
}): Effect.Effect<Schema.Schema.Type<typeof Article>, Unauthorized | NotFound, Articles | Viewer> =>
  Effect.gen(function* () {
    return yield* (yield* Articles).get(input.slug)
  })

/** A fresh reading snapshot, including the total before this opening. */
export const readArticle = (
  input: Schema.Schema.Type<typeof ReadingRequest>,
): Effect.Effect<Schema.Schema.Type<typeof ReadingSnapshot>, Unauthorized | NotFound, Articles | Viewer> =>
  Effect.flatMap(Articles, (articles) => articles.readArticle(input.slug))

/** Each valid call schedules one increment. The server cannot verify a browser opening or detect replay. */
export const recordView = (
  input: Schema.Schema.Type<typeof ViewIncrement>,
): Effect.Effect<void, Unauthorized, Articles | Viewer> =>
  Effect.flatMap(Articles, (articles) => after(articles.recordView(input.id)))

/** Writes the viewer's new article. */
export const create = (
  input: Schema.Schema.Type<typeof PublishArticle>,
): Effect.Effect<
  Schema.Schema.Type<typeof Article>,
  ValidationError | Unauthorized | DraftConflict | NotFound,
  Articles | Viewer
> =>
  Effect.gen(function* () {
    return yield* (yield* Articles).publishNew(input, input.editor)
  })

/** Updates the given fields of the viewer's own article at `slug`. */
export const update = (input: {
  readonly slug: string
  readonly article: Schema.Schema.Type<typeof UpdateArticle>
  readonly editor?: Schema.Schema.Type<typeof DraftRef>
}): Effect.Effect<
  Schema.Schema.Type<typeof Article>,
  ValidationError | Unauthorized | Forbidden | NotFound | DraftConflict,
  Articles | Viewer
> =>
  Effect.gen(function* () {
    return yield* (yield* Articles).publishEdit(input.slug, input.article, input.editor)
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
