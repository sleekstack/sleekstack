import { type OpenApiOptions, statusOf } from '@sleekstack/start'
import * as appErrors from '../../errors'
import { restErrors } from '../../errors'

/** What the REST API's document says about itself: every Controller under `/api/`. */
export const conduitApi: OpenApiOptions = {
  title: 'Conduit API',
  version: '1.0.0',
  description: 'The RealWorld REST API. Authenticate with `Authorization: Token <jwt>` from /api/users/login.',
  prefix: '/api/',
  // An operation that can answer 401 needs the token; the others take it to show the viewer's flags.
  security: {
    name: 'Token',
    scheme: {
      type: 'apiKey',
      in: 'header',
      name: 'Authorization',
      description: '`Token <jwt>`, the token /api/users/login or /api/users answers',
    },
  },
  // Every operation documents the app errors its Controller declares, at each class's status.
  errorResponse:
    () =>
    ({ identity, tag }) => {
      if (identity !== `errors.ts#${tag}` || !Object.hasOwn(restErrors, tag)) return undefined
      const status = statusOf(appErrors[tag as keyof typeof restErrors])
      return status ? { status, ...restErrors[tag as keyof typeof restErrors] } : undefined
    },
}
