/** @jsxImportSource @sleekstack/ui */

import { tasks } from '../_messages'

export default function* Loading() {
  const { t } = yield* tasks.use
  return (
    <div class="container page">
      <div class="article-preview loading">{t('article.loading')}</div>
    </div>
  )
}
