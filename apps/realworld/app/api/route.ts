import { Controller, type Gen } from '@sleekstack/start'
import { NotFound } from '../../errors'

export default class extends Controller() {
  /** `/api/` itself has no route: the JSON 404, as for an unknown path (a splat never matches zero segments). */
  *GET(): Gen<never, NotFound> {
    return yield* new NotFound({ resource: 'body' })
  }
}
