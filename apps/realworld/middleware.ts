import { Locale, stripBase } from '@sleekstack/router'
import { middleware, redirectResponse } from '@sleekstack/start'
import { Effect, Option } from 'effect'
import { table } from 'virtual:sleekstack/routes'
import { language } from './modules/shared/services/language'
import { Viewer } from './modules/identity'
import { asViewer } from './modules/identity/services/session'

const guarded = Object.entries(table)
  .filter(([name]) => name.startsWith('/(guarded)/'))
  .map(([, path]) => path)

const login = middleware(
  (_, base = '') =>
    asViewer(Effect.map(Viewer, (viewer) => (Option.isNone(viewer) ? redirectResponse(`${base}/login`) : undefined))),
  { paths: guarded },
)

// Browser navigations still need the guarded layout's signedIn Loader.
export default middleware(function* (request, base = '') {
  const locale = yield* Locale
  const decided = locale ? { headers: { 'content-language': locale } } : language.middleware(request, base)
  if (decided instanceof Response) return decided
  const guarded = yield* login(request, base)
  if (guarded) return guarded
  const path = stripBase(base, new URL(request.url).pathname)
  return path === '/settings' || path === '/_sleek/fn/IdentityApi.weeklyDigest'
    ? { ...decided, privateResponse: true }
    : decided
})
