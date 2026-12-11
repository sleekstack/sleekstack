import { openApiViewer } from '@sleekstack/start'
import { conduitApi } from '../_openapi'

/** The REST API's document as a page to read. */
export const GET = () => openApiViewer(conduitApi)
