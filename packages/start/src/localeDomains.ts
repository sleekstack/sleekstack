import { PublicValueError } from './publicValues.js'

export type LocaleDomains = Readonly<Record<string, string>>

export const resolveDomains = (domains: LocaleDomains, bases: readonly string[] = []) => {
  const invalid = () => new PublicValueError({ key: 'localeDomains', reason: 'invalid' })
  const entries = Object.entries(domains)
  if (entries.length < 2) throw invalid()
  const hosts = new Set<string>()
  const locales = new Set<string>()
  const normalized = entries.map(([locale, value]) => {
    const url = URL.parse(value)
    if (
      !/^[a-z]{2,3}(?:-[a-z0-9]+)*$/i.test(locale) ||
      !url ||
      !/^https:\/\/[^\s/@?#\\,]+\/?$/i.test(value) ||
      /:\/?$/.test(value)
    )
      throw invalid()
    const host = url.hostname.replace(/\.$/, '')
    if (hosts.has(host) || locales.has(locale.toLowerCase())) throw invalid()
    hosts.add(host)
    locales.add(locale.toLowerCase())
    return [locale, url.origin] as const
  })
  const byOrigin = new Map(normalized.map(([locale, origin]) => [origin, locale]))
  const origins = Object.freeze(Object.fromEntries(normalized))
  const legacy = new Map<string, string>()
  for (const base of bases) {
    const locale = base.slice(1)
    if (!base.startsWith('/') || !Object.hasOwn(origins, locale)) throw invalid()
    legacy.set(locale, origins[locale]!)
  }
  return { origins, byOrigin, legacy }
}

export const localeRedirect = (url: URL, legacy: ReadonlyMap<string, string>): Response | undefined => {
  const [segment, ...rest] = url.pathname.slice(1).split('/')
  const origin = segment && legacy.get(segment)
  if (!origin) return
  const path = '/' + rest.join('/')
  try {
    const decoded = decodeURIComponent(path)
    if (
      decoded.includes('//') ||
      /[\\\u0000-\u001f\u007f]/.test(decoded) ||
      /%2f/i.test(path) ||
      legacy.has(decoded.split('/')[1]!)
    )
      return new Response(null, { status: 400 })
  } catch {
    return new Response(null, { status: 400 })
  }
  return new Response(null, { status: 308, headers: { location: origin + path + url.search } })
}
