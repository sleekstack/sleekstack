import { Controller, type Gen, openApiViewer } from '@sleekstack/start'
import { conduitApi } from '../_openapi'

export default class extends Controller() {
  /** The REST API's document as a page to read. */
  *GET(): Gen<Response> {
    return yield* openApiViewer(conduitApi)
  }
}
