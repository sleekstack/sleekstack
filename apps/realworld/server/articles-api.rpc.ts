import { after, type FormFeedback, type Gen, type RpcOptions } from '@sleekstack/start'
import { Effect, Schema } from 'effect'
import { type Forbidden, type NotFound, Unauthorized, ValidationError } from '../errors'
import {
  ArticleDraft,
  type Article,
  type ArticleList,
  type ArticleQuery,
  type DraftConflict,
  type DraftRef,
  type PublishArticle,
  type Page,
  type ReadingRequest,
  type ReadingSnapshot,
  type UpdateArticle,
  type ViewIncrement,
} from '../modules/articles'
import type { Viewer } from '../modules/identity'
import { Articles } from '../modules/articles/services/articles'

const newArticleFeedback = (error: unknown): FormFeedback => {
  if (error instanceof ValidationError) {
    return {
      issues: Object.keys(error.errors).map((field) => ({
        path: [field],
        reason: error.reasons?.[field] === 'blank' ? 'blank' : 'invalid',
      })),
    }
  }
  return { issues: [], reason: error instanceof Unauthorized ? 'Unauthorized' : 'Failure' }
}

export const options: RpcOptions = {
  createFromForm: { formFeedback: { path: '/editor', next: '/', project: newArticleFeedback } },
}

const readTags = Schema.decodeUnknownEffect(Schema.fromJsonString(ArticleDraft.fields.tagList))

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

/** Publishes from the editor's Form fallback. */
export function* createFromForm(input: {
  readonly title: string
  readonly description: string
  readonly body: string
  readonly tagListJson: string
  readonly editor?: typeof DraftRef.Type
}): Gen<Article, ValidationError | Unauthorized | DraftConflict | NotFound, Articles | Viewer> {
  const { tagListJson, editor, ...fields } = input
  const tagList = yield* readTags(tagListJson).pipe(
    Effect.mapError(() => new ValidationError({ errors: { tagListJson: ['must be a JSON list of tags'] } })),
  )
  return yield* (yield* Articles).publishNew({ ...fields, tagList }, editor)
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
