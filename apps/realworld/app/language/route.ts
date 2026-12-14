import { supportedChoice } from '@sleekstack/i18n'
import { match, withBase } from '@sleekstack/router'
import { Cookies, readBody, Request } from '@sleekstack/start'
import { Effect, Option, Schema } from 'effect'
import { table } from 'virtual:sleekstack/routes'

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
  Schema.Struct({
    locale: supportedChoice(['en', 'de']),
    returnTo: Schema.String.check(Schema.makeFilter(localPage)),
  }),
)

export const POST = () =>
  Effect.gen(function* () {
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
    let location = withBase(locale === 'de' ? '/de' : '', pathname) + search
    if (locale === 'en' && pathname === '/' && !request.headers.has('sec-fetch-site'))
      location += `${search ? '&' : '?'}__sleek_lang=en`
    yield* Effect.orDie(
      (yield* Cookies).set('conduit_lang', locale, {
        path: '/',
        maxAge: 31536000,
        httpOnly: true,
        sameSite: 'Lax',
        secure: url.protocol === 'https:',
      }),
    )
    return new Response(null, { status: 303, headers: { location, 'cache-control': 'private, no-store' } })
  })
