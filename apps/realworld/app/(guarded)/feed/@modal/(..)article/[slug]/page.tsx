/** @jsxImportSource @sleekstack/ui */
import { useLoader } from '@sleekstack/router'
import { Effect } from 'effect'
import { markdown } from '../../../../../../modules/articles'
import { article } from '../../../../../../modules/shared/loaders'

/**
 * An article opened from Your Feed, over the feed: the feed stays where it was, and Back closes it. A reload of its URL,
 * or "Open the full page" (a full load: the router does not take a `target` link), shows the article page.
 */
export default function* ArticleModal() {
  const a = yield* useLoader(article)
  const close = Effect.sync(() => history.back())
  return (
    <dialog open class="article-modal" aria-labelledby="article-modal-title">
      <div class="container">
        <h1 id="article-modal-title">{a.title}</h1>
        <p class="article-modal-description">{a.description}</p>
        <div class="article-content">{markdown(a.body)}</div>
        <a class="btn btn-sm btn-outline-primary" href={`/article/${encodeURIComponent(a.slug)}`} target="_top">
          Open the full page
        </a>{' '}
        <button class="btn btn-sm btn-outline-secondary" type="button" onClick={close}>
          Close
        </button>
      </div>
    </dialog>
  )
}

export const loaders = [article]
