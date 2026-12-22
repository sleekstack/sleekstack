import { router } from '@sleekstack/router'
import { intercepts, notFound, pages as routePages, table } from 'virtual:sleekstack/routes'

/**
 * The pages, one `page.tsx` per folder under `app/` (the root layout adds the header and `viewer`, `(guarded)` adds
 * `signedIn`): rendered by `start` on the server and run by `startRouter` in the browser, which also takes the
 * intercepting pages (an article opened from a feed shows over it).
 */
export const pages = router({ table, pages: routePages, notFound, intercepts })
