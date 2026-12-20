import type { AuthSecret } from '@sleekstack/auth'
import { Controller, type Cookies, type Gen, Request } from '@sleekstack/start'
import { Storage } from '@sleekstack/storage'
import { Effect, Option } from 'effect'
import { DraftRepository } from '../../../modules/articles/services/draft-repository'
import { coverKey } from '../../../modules/articles'
import { Viewer } from '../../../modules/identity'
import { asViewer } from '../../../modules/identity/services/session'
import type { UserRepository } from '../../../modules/identity/services/user-repository'

export default class extends Controller({ drafts: DraftRepository, request: Request, storage: Storage }) {
  *GET(input: {
    readonly params: { readonly id: string }
  }): Gen<Response, never, AuthSecret | Cookies | UserRepository> {
    const viewer = yield* asViewer(Viewer)
    const key = coverKey(input.params.id)
    const current =
      Option.isSome(viewer) && (yield* this.drafts.hasPrivateCover(viewer.value.id, key).pipe(Effect.orDie))
    const response = current ? yield* this.storage.serve(this.request, key) : new Response(null, { status: 404 })
    response.headers.set('cache-control', 'private, no-store')
    return response
  }
}
