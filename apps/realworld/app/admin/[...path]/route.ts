import { Controller, type Gen, type NotFoundPage } from '@sleekstack/start'
import { type AdminRequires, conduitAdmin } from '../../../modules/shared/services/admin'

type Input = { readonly params: { readonly path: string } }

export default class extends Controller() {
  /** An admin list or form, for a moderator; anyone else gets the not-found page. */
  *GET(input: Input): Gen<Response, NotFoundPage, AdminRequires> {
    return yield* conduitAdmin.serve(input.params.path)
  }

  /** Saves an admin form or deletes rows, then goes back to the list. */
  *POST(input: Input): Gen<Response, NotFoundPage, AdminRequires> {
    return yield* conduitAdmin.serve(input.params.path)
  }
}
