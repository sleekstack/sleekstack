import type { AuthSecret } from '@sleekstack/auth'
import { Controller, type Cookies, type Gen, Request } from '@sleekstack/start'
import type { Storage } from '@sleekstack/storage'
import { Option } from 'effect'
import { Covers } from '../../../modules/articles/services/covers'
import { Viewer } from '../../../modules/identity'
import { asViewer } from '../../../modules/identity/services/session'
import type { UserRepository } from '../../../modules/identity/services/user-repository'

export default class extends Controller({ covers: Covers, request: Request }) {
  *GET(input: {
    readonly params: { readonly id: string }
  }): Gen<Response, never, AuthSecret | Cookies | UserRepository | Storage> {
    const viewer = yield* asViewer(Viewer)
    const author = Option.getOrUndefined(Option.map(viewer, (v) => v.id))
    return yield* this.covers.serve(this.request, input.params.id, { author })
  }
}
