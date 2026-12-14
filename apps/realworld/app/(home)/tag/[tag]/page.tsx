/** @jsxImportSource @sleekstack/ui */
import { Retry, useLoader } from '@sleekstack/router'
import { Effect, Option } from 'effect'
import { ArticlesApi } from 'virtual:sleek/rpc'
import { tagArticles, TagPage } from '../../../_home'

export default function* Page() {
  if (Option.isSome(yield* Effect.serviceOption(Retry))) yield* useLoader(tagArticles.first)
  return <TagPage />
}

export const loaders = [tagArticles.first]


/** Signed-out visitors share each tag page, rendered again at most once a minute. */
export const revalidate = 60

/** The popular tags' pages are rendered ahead of any visitor by `sleekstack prerender`. */
export const staticParams = Effect.map(
  Effect.flatMap(ArticlesApi, (api) => api.tags()),
  (tags) => tags.map((tag) => ({ tag })),
)
