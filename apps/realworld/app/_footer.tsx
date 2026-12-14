/** @jsxImportSource @sleekstack/ui */
import { Effect, Option } from 'effect'
import { Base, Link, match, Route, stripBase } from '@sleekstack/router'
import { PublicValues } from '@sleekstack/start/client'
import { table } from 'virtual:sleekstack/routes'

import { otherLanguage, shell } from './_messages'

/** A missing route has no equivalent Page, so its switch returns to Home. */
export const Footer = function* () {
  const { t, locale } = yield* shell.use
  const other = otherLanguage(locale)
  const values = yield* PublicValues
  const destination =
    values.PUBLIC_CONDUIT_DE_URL && (other.lang === 'de' ? values.PUBLIC_CONDUIT_DE_URL : values.PUBLIC_CONDUIT_URL)
  const route = yield* Effect.serviceOption(Route)
  const base = yield* Base
  const returnTo = Option.isSome(route) ? route.value.pathname + route.value.search : '/'
  // Retained layouts and intercepted articles keep the previous Route until the next document load.
  const currentPage = () => {
    const path = stripBase(base, location.pathname)
    if (!path || Option.isNone(match(table, path)) || history.state?.sleekRewrite) return returnTo
    return path + location.search
  }
  return (
    <footer>
      <div class="container">
        <Link table={table} href="/" class="logo-font">
          conduit
        </Link>
        <span class="attribution">
          {t('attribution')} <a href="https://thinkster.io">Thinkster</a>. {t('license')}
        </span>{' '}
        {destination ? (
          <a
            href={destination + returnTo}
            hreflang={other.lang}
            lang={other.lang}
            class="btn btn-link btn-sm"
            style="min-height:44px;cursor:pointer;color:#28652b"
            onClick={(event) => {
              event.currentTarget.href = destination + currentPage()
            }}
          >
            {other.label}
          </a>
        ) : (
          <form
            method="post"
            action="/language"
            style="display: inline"
            onSubmit={(event) => {
              event.currentTarget.querySelector<HTMLInputElement>('input[name=returnTo]')!.value = currentPage()
            }}
          >
            <input type="hidden" name="locale" value={other.lang} />
            <input type="hidden" name="returnTo" value={returnTo} />
            <button class="btn btn-link btn-sm" style="min-height:44px;cursor:pointer;color:#28652b" lang={other.lang}>
              {other.label}
            </button>
          </form>
        )}
      </div>
    </footer>
  )
}
