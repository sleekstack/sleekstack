import { Request } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'
import { Effect } from 'effect'
import { ArticleRepository } from '../../../modules/articles/services/article-repository'
import { coverKey } from '../../../modules/articles'

export function* GET(input: { readonly params: { readonly id: string } }) {
  const articles = yield* ArticleRepository
  const key = coverKey(input.params.id)
  const current = () => articles.hasPublishedCover(key).pipe(Effect.orDie)
  const missing = () => new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } })
  if (!(yield* current())) return missing()
  const response = yield* (yield* Storage).serve(yield* Request, key)
  // Publication can change while Storage waits for the encoder.
  if (!(yield* current())) return missing()
  response.headers.set('cache-control', 'no-store')
  return response
}
