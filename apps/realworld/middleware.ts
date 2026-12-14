import { negotiate, supportedChoice } from '@sleekstack/i18n'
import { Locale, match } from '@sleekstack/router'
import { middleware, type MiddlewareResult, redirectResponse } from '@sleekstack/start'
import { Effect, Option, Schema } from 'effect'
import { table } from 'virtual:sleekstack/routes'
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

const locales = ['en', 'de'] as const
const choice = Schema.decodeUnknownOption(supportedChoice(locales))
const preference = (headers: Headers) => {
  // The CookieJar collapses duplicates, but an ambiguous preference must not win.
  const pairs = (headers.get('cookie') ?? '')
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => /^conduit_lang\s*(?:=|$)/.test(pair))
  const saved =
    pairs.length === 1 && pairs[0]!.startsWith('conduit_lang=')
      ? choice(pairs[0]!.slice('conduit_lang='.length))
      : Option.none()
  return Option.getOrElse(saved, () => negotiate(headers.get('accept-language'), locales, 'en'))
}

const vary = 'Cookie, Accept-Language, Sec-Fetch-Site'
const language = (request: Request, base: string): MiddlewareResult => {
  const url = new URL(request.url)
  if (base === '/de') return { headers: { 'content-language': 'de' } }
  if (url.pathname !== '/' || request.method !== 'GET')
    return Option.isSome(match(table, url.pathname)) ? { headers: { 'content-language': 'en' } } : undefined

  const home = { headers: { 'content-language': 'en', vary }, privateResponse: true }
  if (url.searchParams.getAll('__sleek_lang').includes('en')) {
    // Keep the original encoding and order of all other query pairs.
    const search = url.search
      .slice(1)
      .split('&')
      .filter((pair) => !new URLSearchParams(pair).has('__sleek_lang'))
      .join('&')
    return { ...home, rewrite: search ? `/?${search}` : '/' }
  }
  const site = request.headers.get('sec-fetch-site')
  const direct = site === 'none' || (site === null && !request.headers.has('referer'))
  if (direct && preference(request.headers) === 'de')
    return new Response(null, {
      status: 302,
      headers: { location: `/de${url.search}`, vary, 'cache-control': 'private, no-store' },
    })
  return home
}

// Browser navigations still need the guarded layout's signedIn Loader.
export default middleware((request, base = '') =>
  Effect.gen(function* () {
    const locale = yield* Locale
    const decided = locale ? { headers: { 'content-language': locale } } : language(request, base)
    if (decided instanceof Response) return decided
    return (yield* login(request, base)) ?? decided
  }),
)
