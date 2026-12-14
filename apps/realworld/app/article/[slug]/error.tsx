/** @jsxImportSource @sleekstack/ui */
import { shell, tasks } from '../../_messages'
import type { ErrorProps } from '@sleekstack/router'

/** Shown in the layout in place of an article page that failed to load; a missing article is the not-found page. */
export default function* ArticleError({ retry }: ErrorProps) {
  const { t } = yield* tasks.use
  const header = yield* shell.use
  return (
    <div class="container page article-error">
      <h1>{t('article.failed')}</h1>
      <button class="btn btn-outline-primary" type="button" onClick={retry}>
        {header.t('tryAgain')}
      </button>
    </div>
  )
}
