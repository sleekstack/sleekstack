import { Service } from '@sleekstack/start'
import type { Upload } from '@sleekstack/storage'
import { Clock, type Context, Effect } from 'effect'
import { coverUrl, DraftConflict, type ArticleDraft, type DraftRef, type EditorState } from '..'
import { ValidationError } from '../../../errors'
import { requireViewer } from '../../identity/services/identity'
import { Db } from '../../shared/services/db'
import { ArticleRepository } from './article-repository'
import { Covers } from './covers'
import { DraftRepository, type DraftRow } from './draft-repository'
import { authorWrite } from './author-write'
import { ownedArticle } from './policy'

/** The drafts' Repository as a Service holds it. */
type DraftRows = Context.Service.Shape<typeof DraftRepository>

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
  draft: row ? { title: row.title, description: row.description, body: row.body, tagList: row.tagList } : null,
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

export const consumeDraft = (
  drafts: DraftRows,
  covers: Context.Service.Shape<typeof Covers>,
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
    if (article?.coverKey && article.coverKey !== row.coverKey) yield* covers.retire(article.coverKey)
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
  covers: Covers,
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
    const { drafts, covers } = this
    const viewer = yield* requireViewer
    return yield* covers
      .staged(file, (key) =>
        authorWrite(this, viewer, ref.target || null, 'update', (article) =>
          Effect.gen(function* () {
            const previous = yield* checked(drafts, viewer.id, ref.target, article, ref)
            if (change && previous?.coverKey) yield* covers.retire(previous.coverKey)
            if (change === 'discard') {
              yield* drafts.delete({ authorId: viewer.id, target: ref.target })
              return state(ref.target, ref.articleId)
            }
            const tags = !draft && !previous && article ? yield* drafts.tagNames(article.id) : []
            const row: DraftRow = {
              articleId: article?.id ?? null,
              title: draft?.title ?? previous?.title ?? article?.title ?? '',
              description: draft?.description ?? previous?.description ?? article?.description ?? '',
              body: draft?.body ?? previous?.body ?? article?.body ?? '',
              tagList: draft?.tagList ?? previous?.tagList ?? tags,
              revision: crypto.randomUUID(),
              coverAction: typeof change === 'string' ? change : key ? 'replace' : (previous?.coverAction ?? 'keep'),
              coverKey: change ? key : (previous?.coverKey ?? null),
            }
            const values = { ...row, updatedAt: new Date(yield* Clock.currentTimeMillis).toISOString() }
            yield* drafts.upsert(
              { ...values, authorId: viewer.id, target: ref.target },
              { conflict: ['authorId', 'target'] },
            )
            return state(ref.target, ref.articleId, row)
          }),
        ),
      )
      .pipe(
        Effect.catchTag('SqlError', () =>
          Effect.fail(new ValidationError({ errors: { cover: ['could not save the draft'] } })),
        ),
      )
  }
}
