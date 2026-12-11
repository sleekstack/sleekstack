import { Effect } from 'effect'
import { ArticlesApi } from 'virtual:sleek/rpc'
import { popularTags, tagArticles } from '../../../_home'

export { TagPage as default } from '../../../_home'

export const loaders = [popularTags, tagArticles.first]

/** Signed-out visitors share each tag page, rendered again at most once a minute. */
export const revalidate = 60

/** The popular tags' pages are rendered ahead of any visitor by `sleekstack prerender`. */
export const staticParams = Effect.map(
  Effect.flatMap(ArticlesApi, (api) => api.tags()),
  (tags) => tags.map((tag) => ({ tag })),
)
