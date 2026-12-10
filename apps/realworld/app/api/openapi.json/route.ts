import { openApiJson } from '@sleekstack/start'
import { conduitApi } from '../_openapi'

/** The OpenAPI 3.1 document of the REST API, made from the Controllers' Schemas. */
export const GET = () => openApiJson(conduitApi)
