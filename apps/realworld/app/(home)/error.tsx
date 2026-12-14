/** @jsxImportSource @sleekstack/ui */
import type { ErrorProps } from '@sleekstack/router'
import { shell } from '../_messages'

export default function* FeedError({ retry }: ErrorProps) {
  const { t } = yield* shell.use
  return (
    <div class="container page feed-error">
      <div role="alert">
        <h1>{t('articlesFailed')}</h1>
      </div>
      <button class="btn btn-outline-primary btn-lg" type="button" onClick={retry}>
        {t('tryAgain')}
      </button>
    </div>
  )
}
