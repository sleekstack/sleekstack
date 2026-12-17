import { Service } from '@sleekstack/start'
import { readMultipart, Storage, type StorageService, type Upload } from '@sleekstack/storage'
import { Clock, type Context, Effect } from 'effect'
import { coverKey, coverUrl, DraftConflict, type ArticleDraft, type DraftRef, type EditorState } from '..'
import { ValidationError } from '../../../errors'
import { AVATAR } from '../../identity/services/avatar'
import { requireViewer } from '../../identity/services/identity'
import { Db } from '../../shared/services/db'
import { ArticleRepository } from './article-repository'
import { DraftRepository, type DraftRow } from './draft-repository'
import { lockAuthor, ownedArticle } from './policy'

/** The drafts' Repository as a Service holds it. */
type DraftRows = Context.Service.Shape<typeof DraftRepository>

export const readCover = (request: Request) =>
  Effect.andThen(
    requireViewer,
    readMultipart(request, {
      ...AVATAR,
      field: 'cover',
      required: true,
      fields: ['target', 'articleId', 'revision'],
    }),
  )

const read = (drafts: DraftRows, author: number, target: string, articleId: number | null) =>
  Effect.gen(function* () {
    const row = yield* drafts.get({ authorId: author, target })
    if (row && row.articleId !== articleId) return yield* new DraftConflict()
    return row
  })

const state = (target: string, articleId: string, row?: DraftRow): EditorState => ({
  target,
  articleId,
  revision: row?.revision ?? '',
  draft: row
    ? { title: row.title, description: row.description, body: row.body, tagList: JSON.parse(row.tagList) }
    : null,
  cover:
    row?.coverAction === 'replace'
      ? { action: 'replace', previewUrl: coverUrl(row.coverKey!, true) }
      : { action: row?.coverAction ?? 'keep' },
})

const checked = (
  drafts: DraftRows,
  author: number,
  target: string,
  article: { id: number; editorId: string } | null,
  ref: DraftRef,
) =>
  Effect.gen(function* () {
    if (target !== ref.target || (article?.editorId ?? '') !== ref.articleId) return yield* new DraftConflict()
    const row = yield* read(drafts, author, target, article?.id ?? null)
    if ((row?.revision ?? '') !== ref.revision) return yield* new DraftConflict()
    return row
  })

export const retire = (drafts: DraftRows, key: string | null) => (key ? drafts.retire(key) : Effect.void)

// Keys are never reused. Failed deletions stay in the table for the next write.
export const cleanCovers = (drafts: DraftRows, storage: StorageService) =>
  Effect.gen(function* () {
    const unused = yield* drafts.unusedCovers()
    for (const key of unused) {
      yield* Effect.suspend(() => storage.delete(key)).pipe(
        Effect.andThen(drafts.deleteRetiredCover(key)),
        Effect.catchCause(() => Effect.logWarning('Cover deletion deferred')),
      )
    }
  }).pipe(Effect.catchCause(() => Effect.logWarning('Cover cleanup deferred')))

export const consumeDraft = (
  drafts: DraftRows,
  author: number,
  target: string,
  article: { id: number; editorId: string; coverKey: string | null } | null,
  ref?: DraftRef,
) =>
  Effect.gen(function* () {
    if (!ref) return article?.coverKey ?? null
    const row = yield* checked(drafts, author, target, article, ref)
    if (!row) return yield* new DraftConflict()
    yield* drafts.delete({ authorId: author, target })
    if (row.coverAction === 'keep') return article?.coverKey ?? null
    if (article?.coverKey && article.coverKey !== row.coverKey) yield* retire(drafts, article.coverKey)
    return row.coverKey
  })

/**
 * The editor's saved drafts, one per article and author: what the drafts RPC File calls. It is built over `Db` and the
 * Repositories once; `Drafts.Default` is the Layer.
 */
export class Drafts extends Service<Drafts>()('realworld/server/Drafts', {
  sql: Db,
  articles: ArticleRepository,
  drafts: DraftRepository,
}) {
  /** The viewer's saved draft for `target`, an article slug or `''` for a new article, as the editor opens it. */
  *saved(target: string) {
    const viewer = yield* requireViewer
    const article = target
      ? yield* ownedArticle(this.articles, viewer, target, 'update').pipe(Effect.catchTag('SqlError', Effect.die))
      : null
    const row = yield* read(this.drafts, viewer.id, target, article?.id ?? null).pipe(
      Effect.catchTag('SqlError', Effect.die),
    )
    return state(target, article?.editorId ?? '', row)
  }

  /**
   * Saves `draft` over the revision `ref` names, and applies a cover `change`: a new file, keeping or removing the
   * article's cover, or discarding the draft. A stale `ref` is a `DraftConflict`.
   */
  *save(ref: DraftRef, draft?: ArticleDraft, change?: Upload | 'keep' | 'remove' | 'discard') {
    const file = typeof change === 'object' ? change : undefined
    const { sql: db, articles, drafts } = this
    // Read per call, so a request's Storage serves it.
    const storage = yield* Storage
    const viewer = yield* requireViewer
    const key = file ? coverKey(`${crypto.randomUUID()}.${file.extension}`) : null
    let staged = false
    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        yield* lockAuthor(articles, viewer.id)
        const article = ref.target ? yield* ownedArticle(articles, viewer, ref.target, 'update') : null
        const previous = yield* checked(drafts, viewer.id, ref.target, article, ref)
        if (change && previous?.coverKey) yield* retire(drafts, previous.coverKey)
        if (change === 'discard') {
          yield* drafts.delete({ authorId: viewer.id, target: ref.target })
          return state(ref.target, ref.articleId)
        }
        if (file && key) {
          staged = true
          yield* restore(storage.put(key, file.data)).pipe(
            Effect.catchCause(() => Effect.fail(new ValidationError({ errors: { cover: ['could not be stored'] } }))),
          )
        }
        const tags = !draft && !previous && article ? yield* drafts.tagNames(article.id) : []
        const row: DraftRow = {
          articleId: article?.id ?? null,
          title: draft?.title ?? previous?.title ?? article?.title ?? '',
          description: draft?.description ?? previous?.description ?? article?.description ?? '',
          body: draft?.body ?? previous?.body ?? article?.body ?? '',
          tagList: draft ? JSON.stringify(draft.tagList) : (previous?.tagList ?? JSON.stringify(tags)),
          revision: crypto.randomUUID(),
          coverAction: typeof change === 'string' ? change : key ? 'replace' : (previous?.coverAction ?? 'keep'),
          coverKey: change ? key : (previous?.coverKey ?? null),
        }
        const values = { ...row, updatedAt: new Date(yield* Clock.currentTimeMillis).toISOString() }
        yield* drafts.upsert(viewer.id, ref.target, values)
        return state(ref.target, ref.articleId, row)
      }).pipe(
        db.withTransaction,
        Effect.onError(() =>
          staged && key
            ? retire(drafts, key).pipe(
                Effect.catchCause(() =>
                  storage.delete(key).pipe(Effect.catchCause(() => Effect.logError('Cover rollback failed'))),
                ),
              )
            : Effect.void,
        ),
        Effect.ensuring(cleanCovers(drafts, storage)),
        Effect.catchTag('SqlError', () =>
          Effect.fail(new ValidationError({ errors: { cover: ['could not save the draft'] } })),
        ),
      ),
    )
  }
}
