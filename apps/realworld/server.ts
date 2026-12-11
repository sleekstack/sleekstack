import { Cache } from '@sleekstack/cache'
import { start } from '@sleekstack/start'
import { streamScriptHash } from '@sleekstack/ui'
import services from 'virtual:sleek/server-registry'
import { pages } from './app'
import { SESSION } from './modules/identity/services/session'

export { SESSION } from './modules/identity/services/session'
/** The demo data, for `sleekstack db:seed`. */
export { demoSeeders as seeders } from './modules/articles/services/demo-seed'

/**
 * What a page may load in production: the app itself (its fonts included), the RealWorld template's stylesheets and icons, and images (the
 * avatars and article images users link) from any https URL.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  // The home page streams: each boundary arrives with ui's one inline script.
  `script-src 'self' ${streamScriptHash}`,
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "style-src 'self' https://code.ionicframework.com https://demo.productionready.io",
  "font-src 'self' https://code.ionicframework.com",
  // The article page's delete form sits inline with a `style` attribute.
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' https: data:",
].join('; ')

/**
 * The server entry: the REST facade at `/api/` (the Controllers, `route.ts` files under `app/api`), the Server Services and the
 * pages. The infra (`*.layer.ts`, SQLite at `CONDUIT_DB`) and the RPC Files are discovered by `serverServices()`, so no
 * Layer is listed here. The REST API is open to RealWorld clients on any origin (it authenticates by token, never by
 * cookie); everything else refuses cross-site writes.
 */
export const app = start({
  router: pages,
  services,
  cors: [{ path: '/api/', origin: '*' }],
  contentSecurityPolicy,
  // Article pages once lived at `/articles/<slug>`: links to them still land.
  redirects: [{ source: '/articles/:slug', destination: '/article/:slug', permanent: true }],
  // Signed-out visitors share the home and tag pages; a signed-in viewer always gets their own render.
  pageCache: { cache: Cache, sessions: [SESSION] },
  // German pages sit under `/de` (`app/_messages.ts`).
  bases: ['/de'],
})
