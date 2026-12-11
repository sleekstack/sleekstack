import { negotiate } from '@sleekstack/i18n'
import { match, stripBase } from '@sleekstack/router'
import { middleware, redirectResponse } from '@sleekstack/start'
import { Effect, Option } from 'effect'
import { table } from 'virtual:sleekstack/routes'
import { Viewer } from './modules/identity'
import { asViewer } from './modules/identity/services/session'

/** The routes under `app/(guarded)`: only a signed-in viewer may open them. */
const guarded = Object.fromEntries(Object.entries(table).filter(([name]) => name.startsWith('/(guarded)/')))

/**
 * A German page (under `/de`, `server.ts`'s `bases`) answers with `Content-Language: de`. A visitor who opens `/`
 * themselves (typed or bookmarked: `Sec-Fetch-Site: none`) and prefers German is sent to `/de`; a link to `/` from
 * this site (the footer's English link) is followed as it is.
 */
const language = (request: Request, pathname: string) => {
  const german = stripBase('/de', pathname) !== undefined
  if (german) return { headers: { 'content-language': 'de' } }
  const opened = request.method === 'GET' && pathname === '/' && request.headers.get('sec-fetch-site') === 'none'
  return opened && negotiate(request.headers.get('accept-language'), ['en', 'de'], 'en') === 'de'
    ? redirectResponse('/de')
    : undefined
}

/**
 * Sends a signed-out request for a guarded page to `/login` before any page code runs. The `(guarded)` layout's
 * `signedIn` loader stays: a navigation in the browser never reaches the server's middleware.
 */
export default middleware((request) => {
  const pathname = new URL(request.url).pathname
  const decided = language(request, pathname)
  if (decided instanceof Response) return Effect.succeed(decided)
  const path = stripBase('/de', pathname) ?? pathname
  if (Option.isNone(match(guarded, path))) return Effect.succeed(decided)
  return asViewer(
    Effect.map(Viewer, (viewer) =>
      Option.isNone(viewer) ? redirectResponse(decided ? '/de/login' : '/login') : decided,
    ),
  )
})
