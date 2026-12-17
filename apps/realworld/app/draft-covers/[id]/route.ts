import { Request } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'
import { Effect, Option } from 'effect'
import { DraftRepository } from '../../../modules/articles/services/draft-repository'
import { coverKey } from '../../../modules/articles'
import { Viewer } from '../../../modules/identity'
import { asViewer } from '../../../modules/identity/services/session'

export function* GET(input: { readonly params: { readonly id: string } }) {
  const viewer = yield* asViewer(Viewer)
  const key = coverKey(input.params.id)
  const current =
    Option.isSome(viewer) && (yield* (yield* DraftRepository).hasPrivateCover(viewer.value.id, key).pipe(Effect.orDie))
  const response = current ? yield* (yield* Storage).serve(yield* Request, key) : new Response(null, { status: 404 })
  response.headers.set('cache-control', 'private, no-store')
  return response
}
