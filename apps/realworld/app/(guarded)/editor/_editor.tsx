import { Result } from '@sleekstack/core'
import { type DraftSpec, useDraft } from '@sleekstack/record'
import { useThrottler } from '@sleekstack/pacer'
import { Base, Route, useLoader } from '@sleekstack/router'
import { formFeedback, formPost, multipartPost } from '@sleekstack/start/client'
import { Image, useLocal, useAction, useAtomValue, useEffect, useFormStatus, useRef, useSetAtom } from '@sleekstack/ui'
import { Cause, Effect, Fiber, Option, Schema } from 'effect'
import { ArticlesApi, DraftsApi } from 'virtual:sleek/rpc'
import {
  Article,
  ArticleDraft,
  type DraftRef,
  type EditorState,
  useArticle,
  validateNewArticle,
  validateUpdateArticle,
} from '../../../modules/articles'
import { useTask } from '../../_messages'
import { Field } from '../../../modules/shared/field'
import { editorErrors, ErrorList, toPage } from '../../../modules/shared/form'
import { editable, savedDraft } from '../../../modules/shared/loaders'
import { preview } from './_preview-messages'

const articleHref = (slug: string) => `/article/${encodeURIComponent(slug)}`

// `tag` is local until Enter adds it to `tagList`.
const EditorForm = Schema.Struct({ ...ArticleDraft.fields, tag: Schema.String })
type EditorForm = typeof EditorForm.Type

// Seeded from the author's saved draft, else the article being edited, else blank (`None`).
const EditorDraft = {
  schema: () => EditorForm,
  create: (seed) => ({
    ...Article.draft.create(Option.getOrElse(seed, () => ({ title: '', description: '', body: '', tagList: [] }))),
    tag: '',
  }),
  toDto: (form) => Effect.succeed(Article.draft.create(form)),
} satisfies DraftSpec<EditorForm, ArticleDraft, Option.Option<ArticleDraft>>

// Autosave: at most one save a second while the author types, the last edit always saved.
const AUTOSAVE_MS = 1000

/**
 * A new article (`article` null) or an edit of `article`, opened on the author's saved draft when there is one. Each
 * edit is autosaved to that draft, which only the author reads; only Publish Article sends the article, and a publish
 * lands on the saved article.
 */
const Editor = function* ({ article, saved }: { article: Article | null; saved: EditorState }) {
  const { t, failure } = yield* useTask
  const base = yield* Base
  const labels = yield* preview.use
  const previewHref = `${base}/preview${saved.target ? `/${encodeURIComponent(saved.target)}` : ''}`
  const api = yield* ArticlesApi
  const drafts = yield* DraftsApi
  const runtime = yield* Effect.context<DraftsApi>()
  const opened = yield* useRef(article)
  const baseline = opened.current
  const draft = yield* useDraft(EditorDraft, Option.fromNullishOr(saved.draft ?? baseline))
  const acknowledged = yield* useRef(saved)
  const [cover, setCover] = yield* useLocal(saved.cover)
  const [message, setMessage] = yield* useLocal('')
  const blocked = yield* useRef<'cover' | 'text' | 'conflict'>()
  const reference = (): DraftRef => {
    const { target, articleId, revision } = acknowledged.current!
    return { target, articleId, revision }
  }
  const saving = yield* useRef<Fiber.Fiber<void>>(null)
  const publishing = yield* useRef(false)
  const enqueue = (
    write: (ref: DraftRef) => Effect.Effect<EditorState, { _tag: string }, DraftsApi>,
    image = false,
  ) => {
    if (publishing.current) return
    const previous = saving.current
    saving.current = Effect.runForkWith(runtime)(
      Effect.gen(function* () {
        if (previous) yield* Fiber.await(previous)
        if (image) setMessage(t('editor.savingCover'))
        const result = yield* Effect.result(write(reference()))
        if (result._tag === 'Failure') {
          if (result.failure._tag === 'DraftConflict') {
            blocked.current = 'conflict'
            setMessage(t('editor.conflict'))
          } else if (image) {
            blocked.current = 'cover'
            setMessage(result.failure._tag === 'UploadError' ? t('editor.invalidCover') : t('editor.coverFailed'))
          } else if (!blocked.current) {
            blocked.current = 'text'
            setMessage(t('editor.draftFailed'))
          }
          return
        }
        acknowledged.current = result.success
        if (image) setCover(result.success.cover)
        if (image || blocked.current === 'text') {
          blocked.current = null
          setMessage('')
        }
      }),
    )
  }
  const autosave = yield* useThrottler(
    (fields: ArticleDraft) => enqueue((ref) => drafts.save({ ...ref, draft: fields })),
    { wait: AUTOSAVE_MS },
  )
  // Follows every field: an edit (not the seed) is saved, never published.
  yield* useEffect(function* () {
    const fields = {
      title: yield* useAtomValue(draft.field('title')),
      description: yield* useAtomValue(draft.field('description')),
      body: yield* useAtomValue(draft.field('body')),
      tagList: yield* useAtomValue(draft.field('tagList')),
    }
    const dirty = yield* useAtomValue(draft.dirty)
    if (dirty && !publishing.current) autosave.maybeExecute(fields)
  })
  const setBody = yield* useSetAtom(draft.field('body'))
  const setTag = yield* useSetAtom(draft.field('tag'))
  const tagList = yield* useAtomValue(draft.field('tagList'))
  const setTags = yield* useSetAtom(draft.field('tagList'))

  const [published, publish] = yield* useAction(() =>
    Effect.gen(function* () {
      // Save the pending edit before Publish, so a failed publish does not lose it.
      autosave.flush()
      publishing.current = true
      if (saving.current) yield* Fiber.await(saving.current)
      const fields = yield* draft.toDto()
      if (blocked.current) return yield* Effect.fail({ _tag: 'SaveFailed' } as const)
      if (!reference().revision) acknowledged.current = yield* drafts.save({ ...reference(), draft: fields })
      const editor = reference()
      if (baseline) {
        const dto = yield* validateUpdateArticle({
          ...(fields.title !== baseline.title && { title: fields.title }),
          ...(fields.description !== baseline.description && { description: fields.description }),
          ...(fields.body !== baseline.body && { body: fields.body }),
          ...((fields.tagList.length !== baseline.tagList.length ||
            fields.tagList.some((tag, i) => tag !== baseline.tagList[i])) && {
            tagList: fields.tagList,
          }),
        })
        return yield* Effect.tap(api.update({ slug: baseline.slug, article: dto, editor }), (a) =>
          Article.acknowledge(a, { previous: baseline.slug }),
        )
      }
      const dto = yield* validateNewArticle(fields)
      return yield* Effect.tap(api.create({ ...dto, editor }), (a) => Article.acknowledge(a))
    }).pipe(
      Effect.tapError((error) =>
        Effect.sync(() => {
          if (error._tag === 'DraftConflict') setMessage(t('editor.conflict'))
        }),
      ),
      Effect.onError(() => Effect.sync(() => (publishing.current = false))),
    ),
  )
  const { pending } = yield* useFormStatus(published)
  const outcome = yield* useAtomValue(published)
  const publishError = Result.isFailure(outcome)
    ? Option.getOrUndefined(Cause.findErrorOption(outcome.cause))
    : undefined
  const reportedInStatus = publishError?._tag === 'SaveFailed' || publishError?._tag === 'DraftConflict'
  const fallback = article ? undefined : yield* formFeedback(ArticlesApi, 'createFromForm')
  const hasAttempt = !article && (yield* Route).search.startsWith('?attempt=')
  const errors = editorErrors(outcome, fallback, { t, failure, hasAttempt })
  return (
    <div class="editor-page">
      <div class="container page">
        <div class="row">
          <div class="col-md-10 offset-md-1 col-xs-12">
            {saved.draft && <p>{t('editor.saved')}</p>}
            {!reportedInStatus && (
              <div id="editor-errors" role="alert">
                <ErrorList errors={errors.messages} />
              </div>
            )}
            <form action={toPage(published, publish, (a) => articleHref(a.slug))}>
              {!article && <input type="hidden" name="tagListJson" value={JSON.stringify(tagList)} />}
              {!article && saved.revision && (
                <>
                  <input type="hidden" name="editor[target]" value={saved.target} />
                  <input type="hidden" name="editor[articleId]" value={saved.articleId} />
                  <input type="hidden" name="editor[revision]" value={saved.revision} />
                </>
              )}
              <fieldset disabled={pending} style="min-width:0">
                <Field
                  name="title"
                  label={t('editor.title')}
                  value={draft.field('title')}
                  placeholder={t('editor.title')}
                  error={errors.title}
                />
                <Field
                  name="description"
                  label={t('editor.description')}
                  value={draft.field('description')}
                  placeholder={t('editor.description')}
                />
                <fieldset class="form-group" style="min-width:0">
                  {article?.coverUrl && (
                    <figure>
                      <figcaption>{t('editor.publishedCover')}</figcaption>
                      <Image
                        src={article.coverUrl}
                        alt={t('editor.publishedCover')}
                        width={320}
                        height={160}
                        style="display:block;max-width:100%;object-fit:contain"
                      />
                    </figure>
                  )}
                  <label for="cover" style="cursor:pointer">
                    {t('editor.cover')}
                  </label>
                  <input
                    id="cover"
                    name={article ? 'cover' : undefined}
                    class="form-control"
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    style="cursor:pointer;min-height:44px;max-width:100%"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0]
                      if (!file) return
                      event.currentTarget.value = ''
                      autosave.flush()
                      enqueue((ref) => {
                        const data = new FormData()
                        for (const [field, value] of Object.entries(ref)) data.set(field, value)
                        data.set('cover', file)
                        return multipartPost(DraftsApi, 'replaceCover', data)
                      }, true)
                    }}
                  />
                  {cover.action === 'replace' && (
                    <figure>
                      <figcaption>{t('editor.privateCover')}</figcaption>
                      <Image
                        src={cover.previewUrl}
                        alt={t('editor.draftCover')}
                        width={320}
                        height={160}
                        style="display:block;max-width:100%;object-fit:contain"
                      />
                    </figure>
                  )}
                  {cover.action === 'remove' && <p>{t('editor.removing')}</p>}
                  {article?.coverUrl && cover.action !== 'remove' && (
                    <button
                      class="btn btn-outline-danger"
                      type="button"
                      style="cursor:pointer;min-height:44px;max-width:100%;white-space:normal"
                      onClick={() => enqueue((ref) => drafts.removeCover(ref), true)}
                    >
                      {t('editor.removeCover')}
                    </button>
                  )}{' '}
                  {(cover.action !== 'keep' || blocked.current === 'cover') && (
                    <button
                      class="btn btn-outline-secondary"
                      type="button"
                      style="cursor:pointer;min-height:44px;max-width:100%;white-space:normal"
                      onClick={() => enqueue((ref) => drafts.keepCover(ref), true)}
                    >
                      {article?.coverUrl ? t('editor.keepCover') : t('editor.noCover')}
                    </button>
                  )}
                  <div role="status">{message}</div>
                </fieldset>
                <fieldset class="form-group">
                  <label for="body">{t('editor.body')}</label>
                  <textarea
                    class="form-control"
                    id="body"
                    name="body"
                    rows={8}
                    placeholder={t('editor.body')}
                    value={draft.field('body')}
                    onInput={(e) => setBody(e.currentTarget.value)}
                  />
                </fieldset>
                <fieldset class="form-group">
                  <input
                    class="form-control tag-input"
                    type="text"
                    placeholder={t('editor.tag')}
                    aria-label={t('editor.tag')}
                    value={draft.field('tag')}
                    onInput={(e) => setTag(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return
                      // Enter adds the tag; it does not submit the form.
                      e.preventDefault()
                      const tag = e.currentTarget.value.trim()
                      if (tag && !tagList.includes(tag)) setTags([...tagList, tag])
                      setTag('')
                    }}
                  />
                  <div class="tag-list">
                    {tagList.map((tag) => (
                      <span key={tag} class="tag-default tag-pill">
                        <button
                          class="ion-close-round"
                          type="button"
                          style="border:0;background:none;color:inherit;padding:0;cursor:pointer"
                          aria-label={t('editor.remove', { tag })}
                          onClick={() => setTags(tagList.filter((x) => x !== tag))}
                        ></button>
                        {tag}
                      </span>
                    ))}
                  </div>
                </fieldset>
                <a
                  href={previewHref}
                  target="_blank"
                  rel="noopener"
                  class="btn btn-outline-secondary"
                  style="cursor:pointer;min-height:44px;max-width:100%;white-space:normal;margin-bottom:0.5rem"
                >
                  {labels.t('open')}
                </a>
                <button
                  class="btn btn-lg pull-xs-right btn-primary"
                  type="submit"
                  {...(!article ? formPost(ArticlesApi, 'createFromForm', base) : {})}
                >
                  {t('editor.publish')}
                </button>
              </fieldset>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}

const useSaved = Effect.orElseSucceed(useLoader(savedDraft), () => null)

export const NewArticlePage = function* () {
  const saved = yield* useSaved
  const { t } = yield* useTask
  if (!saved) return <div class="container page">{t('editor.failed')}</div>
  return <Editor article={null} saved={saved} />
}

export const EditArticlePage = function* () {
  const a = yield* Effect.result(useLoader(editable))
  const { t } = yield* useTask
  const saved = yield* useSaved
  if (a._tag === 'Failure' || !saved) return <div class="container page">{t('editor.failed')}</div>
  return <Editor article={yield* useArticle(a.success)} saved={saved} />
}
