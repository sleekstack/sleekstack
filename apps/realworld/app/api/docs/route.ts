import { Controller, type Dispatch, type Gen, openApiSend, openApiViewer, type Request } from '@sleekstack/start'
import { conduitApi } from '../_openapi'

export default class extends Controller() {
  /** The REST API's document as a page to read, with a form per operation that sends a request. */
  *GET(): Gen<Response> {
    return yield* openApiViewer(conduitApi)
  }

  /** Sends a request from the reader through the app, and shows the reader with its answer. */
  *POST(): Gen<Response, never, Request | Dispatch> {
    return yield* openApiSend(conduitApi)
  }
}
