import { fill, match } from '@sleekstack/router'
import { Option } from 'effect'

/**
 * A path pattern in the router's syntax (`/articles/:slug`, `/docs/*rest`) and where it goes; the destination names
 * the source's params the same way.
 */
export interface PathRule extends Rule {
  readonly destination: string
}

/** A redirect: `308` when `permanent`, else `307`; the request's query string is kept. */
export interface RedirectRule extends PathRule {
  readonly permanent?: boolean
}

interface Rule {
  /** A router pattern for the original pathname. */
  readonly source: string
  /** Complete URL hostname without port, case-insensitive. */
  readonly host?: string
  /** All fields must be present and equal their exact Fetch values. Names ignore case. */
  readonly requestHeaders?: Readonly<Record<string, string>>
}

/** Response fields for eligible requests, including redirects. Later rules win by field name. */
export interface HeaderRule extends Rule {
  readonly headers: Readonly<Record<string, string>>
}

/** `source`'s params in `pathname`, when it matches. */
const paramsOf = (source: string, pathname: string) =>
  Option.getOrUndefined(Option.map(match({ rule: source }, pathname), (m) => m.params as Record<string, string>))

interface RequestSnapshot {
  readonly url: URL
  readonly headers: Headers
}

const eligible = (rule: Rule, { url, headers }: RequestSnapshot) => {
  const params = paramsOf(rule.source, url.pathname)
  if (!params || (rule.host !== undefined && rule.host.toLowerCase() !== url.hostname.toLowerCase())) return undefined
  if (rule.requestHeaders && !Object.entries(rule.requestHeaders).every(([name, value]) => headers.get(name) === value))
    return undefined
  return params
}

/** Fill the first eligible destination and keep the original query, including repeated keys. */
export const firstMatch = <R extends PathRule>(rules: ReadonlyArray<R>, input: RequestSnapshot) => {
  for (const rule of rules) {
    const params = eligible(rule, input)
    if (params) return { rule, to: fill(rule.destination, params) + input.url.search }
  }
  return undefined
}

/** Select against the original request, before Middleware can change its headers. */
export const headersFor = (rules: ReadonlyArray<HeaderRule>, input: RequestSnapshot) => {
  const fields = new Headers()
  for (const rule of rules) {
    if (!eligible(rule, input)) continue
    for (const [name, value] of Object.entries(rule.headers)) fields.set(name, value)
  }
  return fields
}

const protectedFields = new Set([
  'content-security-policy',
  'strict-transport-security',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'cross-origin-opener-policy',
  'vary',
])

/** Apply only to the per-request answer, after security headers and Session cookies are set. */
export const applyRuleHeaders = (response: Response, fields: Headers) => {
  const { headers } = response
  for (const [name, value] of fields) {
    if (name === 'set-cookie' || name.startsWith('access-control-')) continue
    if (protectedFields.has(name) && headers.has(name)) continue
    if (name === 'cache-control' && headers.get(name) === 'private, no-store') continue
    headers.set(name, value)
  }
  return response
}
