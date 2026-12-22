import { Controller, type Gen, openApiJson } from '@sleekstack/start'
import { conduitApi } from '../_openapi'

export default class extends Controller() {
  /** The OpenAPI 3.1 document of the REST API, made from the Controllers' Schemas. */
  *GET(): Gen<Response> {
    return yield* openApiJson(conduitApi)
  }
}
