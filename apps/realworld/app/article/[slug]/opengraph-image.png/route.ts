import { Controller, type Gen } from '@sleekstack/start'
import { Effect, Option } from 'effect'
import { Viewer } from '../../../../modules/identity'
import { Article, ArticleAdapter } from '../../../../modules/articles'
import { articleCard } from '../../../../modules/articles/services/og-image'

export default class extends Controller({ articles: ArticleAdapter }) {
  /** The article's Open Graph card, as anyone sees the article; 404 (NotFound's status) for no article. */
  *GET(input: {
    readonly params: { readonly slug: string }
  }): Gen<Response, Effect.Error<ReturnType<typeof Article.find>>, never> {
    const article = yield* Article.find(input.params.slug).pipe(
      Effect.provideService(ArticleAdapter, this.articles),
      Effect.provideService(Viewer, Option.none()),
    )
    return new Response(yield* articleCard(article), {
      headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600' },
    })
  }
}
