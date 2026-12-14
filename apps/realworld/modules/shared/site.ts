import { PublicOrigin, PublicValues } from '@sleekstack/start/client'
import { Effect } from 'effect'

export const publicDeclarations = {
  PUBLIC_CONDUIT_DE_URL: {
    build: import.meta.env.PUBLIC_CONDUIT_DE_URL as string | undefined,
    schema: PublicOrigin,
  },
  PUBLIC_CONDUIT_URL: {
    build: import.meta.env.PUBLIC_CONDUIT_URL ?? 'http://localhost:5173',
    schema: PublicOrigin,
  },
}

export const siteDomains = (values: Readonly<Record<string, string | undefined>>) => {
  const de = values.PUBLIC_CONDUIT_DE_URL
  if (!de) return
  const en = values.PUBLIC_CONDUIT_URL
  if (!en || !en.startsWith('https://') || !de.startsWith('https://') || new URL(en).hostname === new URL(de).hostname)
    throw new TypeError('Invalid locale domains')
  return Object.freeze({ en, de })
}

export const pageLanguage = (values: Readonly<Record<string, string>>, url: Location) => {
  const domains = siteDomains(values)
  if (!domains) return { base: /^\/de(\/|$)/.test(url.pathname) ? '/de' : '' }
  if (url.origin !== domains.en && url.origin !== domains.de) throw new TypeError('Unknown locale domain')
  return { base: '', locale: url.origin === domains.de ? 'de' : 'en' }
}

export const siteUrl = (locale: string | undefined) =>
  Effect.map(PublicValues, (values) => {
    if (locale === 'de' && values.PUBLIC_CONDUIT_DE_URL) return values.PUBLIC_CONDUIT_DE_URL
    return values.PUBLIC_CONDUIT_URL ?? publicDeclarations.PUBLIC_CONDUIT_URL.build
  })
