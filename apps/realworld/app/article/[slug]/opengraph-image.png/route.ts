import { Effect, Option } from 'effect'
import { Viewer } from '../../../../modules/identity'
import { Articles } from '../../../../modules/articles/services/articles'
import { articleCard } from '../../../../modules/articles/services/og-image'

/** The article's Open Graph card, as anyone sees the article; 404 for no article. */
export const GET = (input: { readonly params: { readonly slug: string } }) =>
  Effect.gen(function* () {
    const article = yield* (yield* Articles).get(input.params.slug)
    return new Response(yield* articleCard(article), {
      headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600' },
    })
  }).pipe(
    Effect.provideService(Viewer, Option.none()),
    Effect.catchTag('NotFound', () => Effect.succeed(new Response(null, { status: 404 }))),
  )
