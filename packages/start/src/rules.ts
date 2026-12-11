import { fill, match } from '@sleekstack/router'
import { Option } from 'effect'

/**
 * A path pattern in the router's syntax (`/articles/:slug`, `/docs/*rest`) and where it goes; the destination names
 * the source's params the same way.
 */
export interface PathRule {
  readonly source: string
  readonly destination: string
}

/** A redirect: `308` when `permanent`, else `307`; the request's query string is kept. */
export interface RedirectRule extends PathRule {
  readonly permanent?: boolean
}

/** Headers added to every answer for a path matching `source`. */
export interface HeaderRule {
  readonly source: string
  readonly headers: Readonly<Record<string, string>>
}

/** `source`'s params in `pathname`, when it matches. */
const paramsOf = (source: string, pathname: string) =>
  Option.getOrUndefined(Option.map(match({ rule: source }, pathname), (m) => m.params as Record<string, string>))

/** The first rule matching `url`'s path, with its destination filled in and `url`'s query string kept. */
export const firstMatch = <R extends PathRule>(rules: ReadonlyArray<R>, url: URL) => {
  for (const rule of rules) {
    const params = paramsOf(rule.source, url.pathname)
    if (params) return { rule, to: fill(rule.destination, params) + url.search }
  }
  return undefined
}

/** The headers of every rule matching `pathname`, later rules winning. */
export const headersFor = (rules: ReadonlyArray<HeaderRule>, pathname: string): Record<string, string> | undefined => {
  const matched = rules.filter((r) => paramsOf(r.source, pathname))
  return matched.length ? Object.assign({}, ...matched.map((r) => r.headers)) : undefined
}
