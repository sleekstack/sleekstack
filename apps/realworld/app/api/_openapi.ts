import type { OpenApiOptions } from '@sleekstack/start'

/** What the REST API's document says about itself: every Controller under `/api/`. */
export const conduitApi: OpenApiOptions = {
  title: 'Conduit API',
  version: '1.0.0',
  description: 'The RealWorld REST API. Authenticate with `Authorization: Token <jwt>` from /api/users/login.',
  prefix: '/api/',
}
