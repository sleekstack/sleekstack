import { after, type Gen } from '@sleekstack/start'
import { Effect } from 'effect'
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

/** The articles `input` filters, newest first. */
export function* list(
  input: typeof ArticleQuery.Type,
): Gen<typeof ArticleList.Type, ValidationError | Unauthorized, Articles | Viewer> {
  const articles = yield* Articles
  return yield* articles.list(input)
}

/** The articles of the authors the viewer follows, newest first. */
export function* feed(input: Page): Gen<typeof ArticleList.Type, ValidationError | Unauthorized, Articles | Viewer> {
  const articles = yield* Articles
  return yield* articles.feed(input)
}

/** Read an article for preparation or editing without counting a view. */
export function* get(input: { readonly slug: string }): Gen<Article, Unauthorized | NotFound, Articles | Viewer> {
  return yield* (yield* Articles).get(input.slug)
}

/** A fresh reading snapshot, including the total before this opening. */
export const readArticle = (
  input: typeof ReadingRequest.Type,
): Effect.Effect<typeof ReadingSnapshot.Type, Unauthorized | NotFound, Articles | Viewer> =>
  Effect.flatMap(Articles, (articles) => articles.readArticle(input.slug))

/** Each valid call schedules one increment. The server cannot verify a browser opening or detect replay. */
export const recordView = (input: typeof ViewIncrement.Type): Effect.Effect<void, Unauthorized, Articles | Viewer> =>
  Effect.flatMap(Articles, (articles) => after(articles.recordView(input.id)))

/** Writes the viewer's new article. */
export function* create(
  input: typeof PublishArticle.Type,
): Gen<Article, ValidationError | Unauthorized | DraftConflict | NotFound, Articles | Viewer> {
  return yield* (yield* Articles).publishNew(input, input.editor)
}

/** Updates the given fields of the viewer's own article at `slug`. */
export function* update(input: {
  readonly slug: string
  readonly article: typeof UpdateArticle.Type
  readonly editor?: typeof DraftRef.Type
}): Gen<Article, ValidationError | Unauthorized | Forbidden | NotFound | DraftConflict, Articles | Viewer> {
  return yield* (yield* Articles).publishEdit(input.slug, input.article, input.editor)
}

/** Deletes the viewer's own article at `slug`. */
function* remove(input: { readonly slug: string }): Gen<void, Unauthorized | Forbidden | NotFound, Articles | Viewer> {
  const articles = yield* Articles
  return yield* articles.delete(input.slug)
}
export { remove as delete }

/** Favorites the article at `slug`. */
export function* favorite(input: { readonly slug: string }): Gen<Article, Unauthorized | NotFound, Articles | Viewer> {
  const articles = yield* Articles
  return yield* articles.favorite(input.slug)
}

/** Unfavorites the article at `slug`. */
export function* unfavorite(input: {
  readonly slug: string
}): Gen<Article, Unauthorized | NotFound, Articles | Viewer> {
  const articles = yield* Articles
  return yield* articles.unfavorite(input.slug)
}

/** Every tag in use, sorted. */
export function* tags(): Gen<ReadonlyArray<string>, Unauthorized, Articles | Viewer> {
  const articles = yield* Articles
  return yield* articles.tags()
}
