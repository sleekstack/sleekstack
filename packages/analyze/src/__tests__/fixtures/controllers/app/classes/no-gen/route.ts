import { Controller, type Gen } from '@sleekstack/start'
import { Missing } from '../../../schemas'

type Local = Gen<void>

export default class extends Controller() {
  *GET() {} // @error ControllerMethodShape
  *POST(): Local {} // @error ControllerMethodShape

  *HEAD(): Gen<Response> {
    return new Response(null, { status: 204 })
  }

  *OPTIONS(): Gen<never, Missing> {
    return yield* new Missing({ secret: 'missing' })
  }
}
