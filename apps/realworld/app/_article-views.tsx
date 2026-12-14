/** @jsxImportSource @sleekstack/ui */
import { onPageShown } from '@sleekstack/router'
import { Effect } from 'effect'
import { ArticlesApi } from 'virtual:sleek/rpc'
import type { ReadingSnapshot } from '../modules/articles'
import { tasks } from './_messages'

export function* ArticleViews({ snapshot }: { snapshot: ReadingSnapshot }) {
  const { t } = yield* tasks.use
  const { id, views } = snapshot
  yield* onPageShown(
    `article:${id}`,
    Effect.flatMap(ArticlesApi, (api) => api.recordView({ id })),
  )
  return <small class="article-views">{t('article.views', { count: views })}</small>
}
