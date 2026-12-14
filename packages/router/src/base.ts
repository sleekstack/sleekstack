import { Context } from 'effect'

/**
 * The path every page of this render sits under (`/de` for a locale segment), `''` for none. `handle` and
 * `startRouter` set it from their `base` option; `Link` puts it before a local `href`.
 */
export const Base = Context.Reference<string>('@sleekstack/router/Base', {
  defaultValue: () => '',
})

/** A domain can select a language without changing local paths. */
export const Locale = Context.Reference<string | undefined>('@sleekstack/router/Locale', {
  defaultValue: () => undefined,
})

/** `href` under `base` when it is a path on this origin; any other `href` as it is. */
export const withBase = (base: string, href: string): string =>
  !base || !href.startsWith('/') || href.startsWith('//') ? href : href === '/' ? base : base + href

/** `pathname` without `base`, or `undefined` when it is not under it. */
export const stripBase = (base: string, pathname: string): string | undefined =>
  !base ? pathname : pathname === base ? '/' : pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : undefined
