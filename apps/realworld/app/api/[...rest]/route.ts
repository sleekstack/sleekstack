import { Controller, type Gen } from '@sleekstack/start'
import { NotFound } from '../../../errors'

// Keep the routing failure out of OpenAPI's declared Schema errors.
type RoutingFailure = Pick<NotFound, keyof NotFound>

export default class extends Controller() {
  /** An unknown `/api/` path: the JSON 404. Any other method here is `MethodNotAllowed`, which `wrap` answers alike. */
  *GET(_input: { readonly params: { readonly rest: string } }): Gen<never, RoutingFailure> {
    return yield* new NotFound({ resource: 'body' })
  }
}
