import { Effect, Option } from 'effect'
import { Viewer } from '../../../../modules/identity'
import { Article } from '../../../../modules/articles'
import { articleCard } from '../../../../modules/articles/services/og-image'

/** The article's Open Graph card, as anyone sees the article; 404 (NotFound's status) for no article. */
export function* GET(input: { readonly params: { readonly slug: string } }) {
  const article = yield* Effect.provideService(Article.find(input.params.slug), Viewer, Option.none())
  return new Response(yield* articleCard(article), {
    headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600' },
  })
}
