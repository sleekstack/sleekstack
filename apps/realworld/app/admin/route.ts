import { Controller, type Gen, type NotFoundPage } from '@sleekstack/start'
import { type AdminRequires, conduitAdmin } from '../../modules/shared/services/admin'

export default class extends Controller() {
  /** The admin's index, for a moderator; anyone else gets the not-found page. */
  *GET(): Gen<Response, NotFoundPage, AdminRequires> {
    return yield* conduitAdmin.serve('')
  }
}
