/**
 * packages/i18n/src/server.ts
 *
 * `@sleekstack/i18n/server`: the Language choice in Locale segment mode, as a Middleware step and the switch Controller.
 */
import { match, type RouteTable, withBase } from '@sleekstack/router'
import { Cookies, type MiddlewareResult, readBody, Request } from '@sleekstack/start'
import { Effect, Option, Schema } from 'effect'
import { negotiate, supportedChoice } from './i18n.js'

/** The languages of a site in Locale segment mode. */
export interface LanguageOptions<L extends string> {
  /** The supported locales; the first is the default, served without a Locale segment. */
  readonly locales: readonly [L, ...L[]]
  /** Each locale's Locale segment (`{ en: '', de: '/de' }`). */
  readonly bases: { readonly [K in L]: string }
  /** The cookie that keeps the Language choice (`conduit_lang`). */
  readonly cookie: string
  /** The route table: a switch returns only to a Page, and only a Page gets `Content-Language`. */
  readonly table: RouteTable
}

// Marks an explicit switch to the default language, for a browser that blocks the cookie.
const MARKER = '__sleek_lang'
const VARY = 'Cookie, Accept-Language, Sec-Fetch-Site'

/**
 * The Language choice for `options`: `middleware` negotiates direct entry to `/` and labels each Page's language;
 * `switchLanguage` is the `POST` Controller that saves a choice and returns to the Page it came from.
 */
export const languages = <const L extends string>(options: LanguageOptions<L>) => {
  const { locales, bases, cookie, table } = options
  const fallback = locales[0]
  const choice = Schema.decodeUnknownOption(supportedChoice(locales))

  /** The saved choice, else the best `Accept-Language` match, else the default. */
  const preference = (headers: Headers): L => {
    // The CookieJar collapses duplicates, but an ambiguous preference must not win.
    const pairs = (headers.get('cookie') ?? '')
      .split(';')
      .map((pair) => pair.trim())
      .filter((pair) => pair.startsWith(cookie) && /^\s*(?:=|$)/.test(pair.slice(cookie.length)))
    const saved =
      pairs.length === 1 && pairs[0]!.startsWith(`${cookie}=`)
        ? choice(pairs[0]!.slice(cookie.length + 1))
        : Option.none()
    return Option.getOrElse(saved, () => negotiate(headers.get('accept-language'), locales, fallback))
  }

  /** For the root `middleware.ts`, under a request's Locale segment `base`. */
  const middleware = (request: globalThis.Request, base: string): MiddlewareResult => {
    const url = new URL(request.url)
    const segment = locales.find((l) => l !== fallback && bases[l] === base)
    if (segment) return { headers: { 'content-language': segment } }
    if (url.pathname !== '/' || request.method !== 'GET')
      return Option.isSome(match(table, url.pathname)) ? { headers: { 'content-language': fallback } } : undefined

    const home = { headers: { 'content-language': fallback, vary: VARY }, privateResponse: true }
    if (url.searchParams.getAll(MARKER).includes(fallback)) {
      // Keep the original encoding and order of all other query pairs.
      const search = url.search
        .slice(1)
        .split('&')
        .filter((pair) => !new URLSearchParams(pair).has(MARKER))
        .join('&')
      return { ...home, rewrite: search ? `/?${search}` : '/' }
    }
    const site = request.headers.get('sec-fetch-site')
    const direct = site === 'none' || (site === null && !request.headers.has('referer'))
    const preferred = direct ? preference(request.headers) : fallback
    if (preferred !== fallback)
      return new Response(null, {
        status: 302,
        headers: { location: `${bases[preferred]}${url.search}`, vary: VARY, 'cache-control': 'private, no-store' },
      })
    return home
  }

  const localPage = (value: string) => {
    if (!value.startsWith('/') || value.startsWith('//') || value.includes('#')) return false
    try {
      if (/[\\\u0000-\u001f\u007f]/.test(decodeURIComponent(value))) return false
      const url = new URL(value, 'https://local.invalid')
      // Reject paths that the URL parser would normalize to another destination.
      return url.pathname + url.search === value && Option.isSome(match(table, url.pathname))
    } catch {
      return false
    }
  }
  const decodeSwitch = Schema.decodeUnknownOption(
    Schema.Struct({ locale: supportedChoice(locales), returnTo: Schema.String.check(Schema.makeFilter(localPage)) }),
  )

  /** Saves the posted `locale` for a year and sends the browser to `returnTo` under that locale's segment. */
  const switchLanguage = Effect.gen(function* () {
    const request = yield* Request
    const url = new URL(request.url)
    const origin = request.headers.get('origin')
    if (origin && origin !== url.origin) return new Response(null, { status: 403 })
    if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/x-www-form-urlencoded')
      return new Response(null, { status: 400 })
    const body = yield* Effect.promise(() => readBody(request, 1024 * 1024))
    if (body === undefined) return new Response(null, { status: 413 })
    const fields = new URLSearchParams(body)
    const input = decodeSwitch(Object.fromEntries(fields))
    if (fields.size !== 2 || Option.isNone(input)) return new Response(null, { status: 400 })
    const { locale, returnTo } = input.value
    const { pathname, search } = new URL(returnTo, url)
    let location = withBase(bases[locale], pathname) + search
    if (locale === fallback && pathname === '/' && !request.headers.has('sec-fetch-site'))
      location += `${search ? '&' : '?'}${MARKER}=${fallback}`
    yield* Effect.orDie(
      (yield* Cookies).set(cookie, locale, {
        path: '/',
        maxAge: 31536000,
        httpOnly: true,
        sameSite: 'Lax',
        secure: url.protocol === 'https:',
      }),
    )
    return new Response(null, { status: 303, headers: { location, 'cache-control': 'private, no-store' } })
  })

  return { preference, middleware, switchLanguage }
}
