import type { OpenApiOptions } from '@sleekstack/start'
import { articleErrors } from '../../errors'

/** What the REST API's document says about itself: every Controller under `/api/`. */
export const conduitApi: OpenApiOptions = {
  title: 'Conduit API',
  version: '1.0.0',
  description: 'The RealWorld REST API. Authenticate with `Authorization: Token <jwt>` from /api/users/login.',
  prefix: '/api/',
  errorResponse: ({ route, method }) => {
    if (route !== '/api/articles/[slug]' || !['GET', 'PUT', 'DELETE'].includes(method)) return undefined
    return ({ identity, tag }) => {
      if (identity !== `errors.ts#${tag}` || !Object.hasOwn(articleErrors, tag)) return undefined
      return articleErrors[tag as keyof typeof articleErrors]
    }
  },
}
