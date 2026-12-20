import { Controller, type Gen, Request } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'
import { Effect } from 'effect'
import { ArticleRepository } from '../../../modules/articles/services/article-repository'
import { coverKey } from '../../../modules/articles'

export default class extends Controller({ articles: ArticleRepository, request: Request, storage: Storage }) {
  *GET(input: { readonly params: { readonly id: string } }): Gen<Response, never, never> {
    const key = coverKey(input.params.id)
    const current = () => this.articles.hasPublishedCover(key).pipe(Effect.orDie)
    const missing = () => new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
    if (!(yield* current())) return missing()
    const response = yield* this.storage.serve(this.request, key)
    // Publication can change while Storage waits for the encoder.
    if (!(yield* current())) return missing()
    response.headers.set('cache-control', 'no-store')
    return response
  }
}
