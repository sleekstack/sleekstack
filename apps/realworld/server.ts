import { readCover } from './modules/articles/services/drafts'
import { Cache } from '@sleekstack/cache'
import { start } from '@sleekstack/start'
import { streamScriptHash } from '@sleekstack/ui'
import services from 'virtual:sleek/server-registry'
import { pages } from './app'
import { registrationFeedback } from './modules/identity/services/identity'
import { asViewer, SESSION } from './modules/identity/services/session'
import { AVATAR, readSettings } from './modules/identity/services/avatar'
import { deployment } from './modules/shared/services/config'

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
  "style-src 'self' https://code.ionicframework.com https://cdn.jsdelivr.net/gh/gothinkster/realworld@8776403114b1b476309a72d53e029fc205fdbb44/assets/theme/styles.css",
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
  publicValues: deployment,
  localeDomains: deployment.localeDomains,
  services,
  multipart: {
    'DraftsApi.replaceCover': {
      field: 'cover',
      read: (request) => asViewer(readCover(request)),
    },
    'IdentityApi.settings': { field: AVATAR.field, read: (request) => asViewer(readSettings(request)) },
  },
  formFeedback: {
    'IdentityApi.settings': {
      path: '/settings',
      next: '/',
      fields: [['image'], ['imageUrl'], ['username'], ['email'], ['bio'], ['password']],
      project: registrationFeedback,
    },
    'IdentityApi.register': {
      path: '/register',
      next: '/',
      fields: [['username'], ['email'], ['password']],
      project: registrationFeedback,
    },
  },
  cors: [{ path: '/api/', origin: '*' }],
  contentSecurityPolicy,
  redirects: [
    {
      host: deployment.localeDomains ? new URL(deployment.localeDomains.de).hostname : 'legacy.example',
      source: '/articles/:slug',
      destination: '/article/:slug',
      permanent: true,
    },
  ],
  headers: [
    {
      source: '/article/:slug',
      requestHeaders: { 'X-Edition': 'partner' },
      headers: { 'X-Conduit-Edition': 'partner' },
    },
  ],
  rewrites: [
    {
      source: '/read/:slug',
      host: 'read.example',
      requestHeaders: { 'X-Edition': 'partner' },
      destination: '/article/:slug',
    },
    { source: '/read/:slug', destination: '/' },
  ],
  // Signed-out visitors share the home and tag pages; a signed-in viewer always gets their own render.
  pageCache: {
    cache: Cache,
    sessions: [SESSION],
    stale: 30,
    origin: deployment.localeDomains ? undefined : deployment.values.PUBLIC_CONDUIT_URL,
    ...(!deployment.localeDomains && { prerenderLocales: { en: '', de: '/de' } }),
  },
  // In domain mode these are legacy addresses only.
  bases: ['/de'],
})
