/** @jsxImportSource @sleekstack/ui */
import { loader, notFound, useLoader } from '@sleekstack/router'
import { Effect, Schema } from 'effect'
import { ArticleDraft, markdown } from '../../../modules/articles'
import { savedDraft } from '../../../modules/shared/loaders'
import { preview } from '../editor/_preview-messages'

const previewText = loader(
  'previewText',
  Schema.NullOr(ArticleDraft),
  savedDraft.load.pipe(
    Effect.map(({ draft }) => draft),
    Effect.catchTags({ Forbidden: notFound, NotFound: notFound, DraftConflict: notFound }),
  ),
)

export const loaders = [previewText]

export default function* Preview() {
  const { t } = yield* preview.use
  const saved = yield* Effect.result(useLoader(previewText))
  if (saved._tag === 'Failure')
    return (
      <div class="container page" role="alert">
        {t('failed')}
      </div>
    )
  const draft = saved.success
  if (!draft) return <div class="container page">{t('empty')}</div>
  return (
    <article class="article-page" style="overflow-wrap:anywhere">
      <div class="banner">
        <div class="container">
          <p>{t('heading')}</p>
          <h1>{draft.title || t('untitled')}</h1>
        </div>
      </div>
      <div class="container page">
        <div class="row article-content">
          <div class="col-md-12">
            {markdown(draft.body)}
            <ul class="tag-list">
              {draft.tagList.map((tag) => (
                <li
                  key={tag}
                  class="tag-default tag-pill tag-outline"
                  style="white-space:normal;max-width:100%;color:#555"
                >
                  {tag}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </article>
  )
}
