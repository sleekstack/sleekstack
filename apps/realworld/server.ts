import { start } from '@sleekstack/start'
import services from 'virtual:sleek/server-registry'
import { pages } from './app'

export { SESSION } from './modules/identity/services/session'

/**
 * The server entry: the REST facade at `/api/` (the Controllers, `route.ts` files under `app/api`), the Server Services and the
 * pages. The infra (`*.layer.ts`, SQLite at `CONDUIT_DB`) and the RPC Files are discovered by `serverServices()`, so no
 * Layer is listed here.
 */
export const app = start({ router: pages, services })
