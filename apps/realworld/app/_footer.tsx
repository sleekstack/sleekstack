/** @jsxImportSource @sleekstack/ui */
import { Link } from '@sleekstack/router'
import { table } from 'virtual:sleekstack/routes'
import { otherLanguage, shell } from './_messages'

/**
 * Every page's footer, the not-found page's included, with a link to the other language's home page: `hreflang`
 * makes it a document load, which starts the app under that language's base.
 */
export const Footer = function* () {
  const { t, locale } = yield* shell.use
  const other = otherLanguage(locale)
  return (
    <footer>
      <div class="container">
        <Link table={table} href="/" class="logo-font">
          conduit
        </Link>
        <span class="attribution">
          {t('attribution')} <a href="https://thinkster.io">Thinkster</a>. {t('license')}{' '}
          <a href={other.href} hreflang={other.lang} lang={other.lang}>
            {other.label}
          </a>
        </span>
      </div>
    </footer>
  )
}
