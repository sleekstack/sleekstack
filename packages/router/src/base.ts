import { Context, Effect } from 'effect'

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

/**
 * The site's public origin for this render (`https://conduit.example`): `handle` and `startRouter` set it from their
 * `origin` option, else the request's or the page's own. Metadata resolves its relative URLs against it.
 */
export const SiteOrigin = Context.Reference<string | undefined>('@sleekstack/router/SiteOrigin', {
  defaultValue: () => undefined,
})

/** A local `path` as an absolute URL: the `SiteOrigin`, then the `Base`, then `path`. Any other URL as it is. */
export const absoluteUrl = (path: string): Effect.Effect<string> =>
  Effect.map(Effect.all([SiteOrigin, Base]), ([origin, base]) =>
    origin && path.startsWith('/') && !path.startsWith('//') ? origin.replace(/\/$/, '') + withBase(base, path) : path,
  )
