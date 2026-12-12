/** @jsxImportSource @sleekstack/ui */
import { type DraftSpec, useDraft } from '@sleekstack/model'
import { useThrottler } from '@sleekstack/pacer'
import { useLoader } from '@sleekstack/router'
import { useAction, useAtomValue, useEffect, useFormStatus, useRef, useSetAtom } from '@sleekstack/ui'
import { Effect, Fiber, Option, Schema } from 'effect'
import { ArticlesApi, DraftsApi } from 'virtual:sleek/rpc'
import {
  type Article,
  type ArticleDraft,
  ArticleRecord,
  type NewArticle,
  pushWritten,
  useArticle,
} from '../../../modules/articles'
import { Field } from '../../../modules/shared/field'
import { ErrorList, errorsOf, toPage } from '../../../modules/shared/form'
import { editable, savedDraft } from '../../../modules/shared/loaders'

const articleHref = (slug: string) => `/article/${encodeURIComponent(slug)}`

// `tag` is the tag input, added to `tagList` with Enter; it is not sent. The server checks the required fields.
const EditorForm = Schema.Struct({
  title: Schema.String,
  description: Schema.String,
  body: Schema.String,
  tag: Schema.String,
  tagList: Schema.Array(Schema.String),
})
type EditorForm = typeof EditorForm.Type

// Seeded from the author's saved draft, else the article being edited, else blank (`None`).
const EditorDraft = {
  schema: () => EditorForm,
  create: (seed) => {
    const a = Option.getOrNull(seed)
    return {
      title: a?.title ?? '',
      description: a?.description ?? '',
      body: a?.body ?? '',
      tag: '',
      tagList: a?.tagList ?? [],
    }
  },
  toDto: ({ title, description, body, tagList }) => Effect.succeed({ title, description, body, tagList }),
} satisfies DraftSpec<EditorForm, NewArticle, Option.Option<ArticleDraft>>

// Autosave: at most one save a second while the author types, the last edit always saved.
const AUTOSAVE_MS = 1000

/**
 * A new article (`article` null) or an edit of `article`, opened on the author's saved draft when there is one. Each
 * edit is autosaved to that draft, which only the author reads; only Publish Article sends the article, and a publish
 * lands on the saved article.
 */
const Editor = function* ({ article, saved }: { article: Article | null; saved: ArticleDraft | null }) {
  const api = yield* ArticlesApi
  const drafts = yield* DraftsApi
  const runtime = yield* Effect.context<never>()
  const target = article?.slug ?? ''
  const draft = yield* useDraft(EditorDraft, Option.fromNullishOr(saved ?? article))
  const saving = yield* useRef<Fiber.Fiber<void>>(null)
  const publishing = yield* useRef(false)
  const autosave = yield* useThrottler(
    (fields: ArticleDraft) => {
      // The throttler can also flush on unmount, after Publish has dropped the draft.
      if (publishing.current) return
      const previous = saving.current
      saving.current = Effect.runForkWith(runtime)(
        Effect.andThen(
          previous ? Fiber.await(previous) : Effect.void,
          Effect.ignore(drafts.save({ target, draft: fields })),
        ),
      )
    },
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
  // The answer is pushed; a new title gives a new slug, a new id, so the old one is evicted.
  const [published, publish] = yield* useAction(() =>
    Effect.gen(function* () {
      // Save the pending edit before Publish, so a failed publish does not lose it.
      autosave.flush()
      publishing.current = true
      if (saving.current) yield* Fiber.await(saving.current)
      const dto = yield* draft.toDto()
      return yield* article
        ? Effect.tap(api.update({ slug: article.slug, article: dto }), (a) =>
            Effect.andThen(pushWritten(a), a.slug === article.slug ? Effect.void : ArticleRecord.evict(article.slug)),
          )
        : Effect.tap(api.create(dto), pushWritten)
    }).pipe(Effect.onError(() => Effect.sync(() => (publishing.current = false)))),
  )
  const { pending } = yield* useFormStatus(published)
  const outcome = yield* useAtomValue(published)
  return (
    <div class="editor-page">
      <div class="container page">
        <div class="row">
          <div class="col-md-10 offset-md-1 col-xs-12">
            <ErrorList errors={errorsOf(outcome)} />
            <form action={toPage(published, publish, (a) => articleHref(a.slug))}>
              <fieldset disabled={pending}>
                <Field value={draft.field('title')} placeholder="Article Title" />
                <Field value={draft.field('description')} placeholder="What's this article about?" />
                <fieldset class="form-group">
                  <textarea
                    class="form-control"
                    rows={8}
                    placeholder="Write your article (in markdown)"
                    value={draft.field('body')}
                    onInput={(e) => setBody(e.currentTarget.value)}
                  />
                </fieldset>
                <fieldset class="form-group">
                  <input
                    class="form-control tag-input"
                    type="text"
                    placeholder="Enter tags"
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
                    {tagList.map((t) => (
                      <span key={t} class="tag-default tag-pill">
                        <i
                          class="ion-close-round"
                          role="button"
                          aria-label={`Remove ${t}`}
                          onClick={() => setTags(tagList.filter((x) => x !== t))}
                        ></i>
                        {t}
                      </span>
                    ))}
                  </div>
                </fieldset>
                <button class="btn btn-lg pull-xs-right btn-primary" type="submit">
                  Publish Article
                </button>
              </fieldset>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}

// A draft that could not be loaded opens the editor without it.
const useSaved = Effect.orElseSucceed(useLoader(savedDraft), () => null)

export const NewArticlePage = function* () {
  return <Editor article={null} saved={yield* useSaved} />
}

export const EditArticlePage = function* () {
  const a = yield* Effect.result(useLoader(editable))
  if (a._tag === 'Failure') return <div class="container page">The article could not be loaded: try again.</div>
  return <Editor article={yield* useArticle(a.success)} saved={yield* useSaved} />
}
