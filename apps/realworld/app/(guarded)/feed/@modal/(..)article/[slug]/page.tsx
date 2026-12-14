/** @jsxImportSource @sleekstack/ui */
import { ArticleViews } from '../../../../../_article-views'
import { tasks } from '../../../../../_messages'
import { Base, useLoader, withBase } from '@sleekstack/router'
import { Effect } from 'effect'
import { markdown } from '../../../../../../modules/articles'
import { reading } from '../../../../../../modules/shared/loaders'

/**
 * An article opened from Your Feed, over the feed: the feed stays where it was, and Back closes it. A reload of its URL,
 * or "Open the full page" (a full load: the router does not take a `target` link), shows the article page.
 */
export default function* ArticleModal() {
  const snapshot = yield* useLoader(reading)
  const a = snapshot.article
  const { t } = yield* tasks.use
  const base = yield* Base
  const close = Effect.sync(() => history.back())
  return (
    <dialog open class="article-modal" aria-labelledby="article-modal-title">
      <div class="container">
        <h1 id="article-modal-title">{a.title}</h1>
        <ArticleViews snapshot={snapshot} />
        <p class="article-modal-description">{a.description}</p>
        <div class="article-content">{markdown(a.body)}</div>
        <a
          class="btn btn-sm btn-outline-primary"
          href={withBase(base, `/article/${encodeURIComponent(a.slug)}`)}
          target="_top"
        >
          {t('article.full')}
        </a>{' '}
        <button class="btn btn-sm btn-outline-secondary" type="button" onClick={close}>
          {t('article.close')}
        </button>
      </div>
    </dialog>
  )
}

export const loaders = [reading]
