import { readMultipart, Storage, type StorageService, type Upload } from '@sleekstack/storage'
import { Clock, Effect } from 'effect'
import { DraftConflict, type ArticleDraft, type DraftRef, type EditorState } from '..'
import { ValidationError } from '../../../errors'
import { AVATAR } from '../../identity/services/avatar'
import { requireViewer } from '../../identity/services/identity'
import { Db } from '../../shared/services/db'
import { lockAuthor, ownedArticle } from './policy'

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

interface Row {
  article_id: number | null
  title: string
  description: string
  body: string
  tag_list: string
  revision: string
  cover_action: 'keep' | 'remove' | 'replace'
  cover_key: string | null
}

export const coverKey = (id: string) => `article-images/${id}`
export const coverUrl = (key: string, preview = false) =>
  `/${preview ? 'draft-covers' : 'covers'}/${key.slice(coverKey('').length)}`

const read = (sql: Db, author: number, target: string, articleId: number | null) =>
  Effect.gen(function* () {
    const [row] = yield* sql<Row>`SELECT * FROM drafts WHERE author_id = ${author} AND target = ${target}`
    if (row && row.article_id !== articleId) return yield* new DraftConflict()
    return row
  })

const state = (target: string, articleId: string, row?: Row): EditorState => ({
  target,
  articleId,
  revision: row?.revision ?? '',
  draft: row
    ? { title: row.title, description: row.description, body: row.body, tagList: JSON.parse(row.tag_list) }
    : null,
  cover:
    row?.cover_action === 'replace'
      ? { action: 'replace', previewUrl: coverUrl(row.cover_key!, true) }
      : { action: row?.cover_action ?? 'keep' },
})

export const savedDraft = (target: string) =>
  Effect.gen(function* () {
    const sql = yield* Db
    const viewer = yield* requireViewer
    const article = target ? yield* ownedArticle(sql, viewer, target, 'update') : null
    return state(target, article?.editor_id ?? '', yield* read(sql, viewer.id, target, article?.id ?? null))
  }).pipe(Effect.catchTag('SqlError', Effect.die))

const checked = (
  sql: Db,
  author: number,
  target: string,
  article: { id: number; editor_id: string } | null,
  ref: DraftRef,
) =>
  Effect.gen(function* () {
    if (target !== ref.target || (article?.editor_id ?? '') !== ref.articleId) return yield* new DraftConflict()
    const row = yield* read(sql, author, target, article?.id ?? null)
    if ((row?.revision ?? '') !== ref.revision) return yield* new DraftConflict()
    return row
  })

export const retire = (sql: Db, key: string | null) =>
  key
    ? sql`INSERT INTO retired_covers (cover_key) VALUES (${key}) ON CONFLICT DO NOTHING`.pipe(Effect.asVoid)
    : Effect.void

// Keys are never reused. Failed deletions stay in the table for the next write.
export const cleanCovers = (sql: Db, storage: StorageService) =>
  Effect.gen(function* () {
    const unused = yield* sql<{ cover_key: string }>`SELECT r.cover_key FROM retired_covers r
    WHERE NOT EXISTS (SELECT 1 FROM articles WHERE cover_key = r.cover_key)
      AND NOT EXISTS (SELECT 1 FROM drafts WHERE cover_key = r.cover_key)`
    for (const { cover_key } of unused) {
      yield* Effect.suspend(() => storage.delete(cover_key)).pipe(
        Effect.andThen(sql`DELETE FROM retired_covers WHERE cover_key = ${cover_key}`),
        Effect.catchCause(() => Effect.logWarning('Cover deletion deferred')),
      )
    }
  }).pipe(Effect.catchCause(() => Effect.logWarning('Cover cleanup deferred')))

export const consumeDraft = (
  sql: Db,
  author: number,
  target: string,
  article: { id: number; editor_id: string; cover_key: string | null } | null,
  ref?: DraftRef,
) =>
  Effect.gen(function* () {
    if (!ref) return article?.cover_key ?? null
    const row = yield* checked(sql, author, target, article, ref)
    if (!row) return yield* new DraftConflict()
    yield* sql`DELETE FROM drafts WHERE author_id = ${author} AND target = ${target}`
    if (row.cover_action === 'keep') return article?.cover_key ?? null
    if (article?.cover_key && article.cover_key !== row.cover_key) yield* retire(sql, article.cover_key)
    return row.cover_key
  })

export const saveDraft = (ref: DraftRef, draft?: ArticleDraft, change?: Upload | 'keep' | 'remove' | 'discard') =>
  Effect.gen(function* () {
    const file = typeof change === 'object' ? change : undefined
    const sql = yield* Db
    const viewer = yield* requireViewer
    const storage = yield* Storage
    const key = file ? coverKey(`${crypto.randomUUID()}.${file.extension}`) : null
    let staged = false
    return yield* Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        yield* lockAuthor(sql, viewer.id)
        const article = ref.target ? yield* ownedArticle(sql, viewer, ref.target, 'update') : null
        const previous = yield* checked(sql, viewer.id, ref.target, article, ref)
        if (change && previous?.cover_key) yield* retire(sql, previous.cover_key)
        if (change === 'discard') {
          yield* sql`DELETE FROM drafts WHERE author_id = ${viewer.id} AND target = ${ref.target}`
          return state(ref.target, ref.articleId)
        }
        if (file && key) {
          staged = true
          yield* restore(storage.put(key, file.data)).pipe(
            Effect.catchCause(() => Effect.fail(new ValidationError({ errors: { cover: ['could not be stored'] } }))),
          )
        }
        const tags =
          !draft && !previous && article
            ? yield* sql<{ name: string }>`
      SELECT t.name FROM tags t JOIN article_tags at ON t.id = at.tag_id WHERE at.article_id = ${article.id} ORDER BY t.name`
            : []
        const row: Row = {
          article_id: article?.id ?? null,
          title: draft?.title ?? previous?.title ?? article?.title ?? '',
          description: draft?.description ?? previous?.description ?? article?.description ?? '',
          body: draft?.body ?? previous?.body ?? article?.body ?? '',
          tag_list: draft
            ? JSON.stringify(draft.tagList)
            : (previous?.tag_list ?? JSON.stringify(tags.map((t) => t.name))),
          revision: crypto.randomUUID(),
          cover_action: typeof change === 'string' ? change : key ? 'replace' : (previous?.cover_action ?? 'keep'),
          cover_key: change ? key : (previous?.cover_key ?? null),
        }
        const values = { ...row, updated_at: new Date(yield* Clock.currentTimeMillis).toISOString() }
        yield* sql`INSERT INTO drafts ${sql.insert({ ...values, author_id: viewer.id, target: ref.target })}
      ON CONFLICT (author_id,target) DO UPDATE SET ${sql.update(values)}`
        return state(ref.target, ref.articleId, row)
      }).pipe(
        sql.withTransaction,
        Effect.onError(() =>
          staged && key
            ? retire(sql, key).pipe(
                Effect.catchCause(() =>
                  storage.delete(key).pipe(Effect.catchCause(() => Effect.logError('Cover rollback failed'))),
                ),
              )
            : Effect.void,
        ),
        Effect.ensuring(cleanCovers(sql, storage)),
      ),
    )
  }).pipe(
    Effect.catchTag('SqlError', () =>
      Effect.fail(new ValidationError({ errors: { cover: ['could not save the draft'] } })),
    ),
  )
