import { Context, Layer, Option } from 'effect'

type Segment<S extends string> = S extends `*${infer K}?`
  ? { readonly [k in K]?: string }
  : S extends `*${infer K}`
    ? { readonly [k in K]: string }
    : S extends `:${infer K}?`
      ? { readonly [k in K]?: string }
      : S extends `:${infer K}`
        ? { readonly [k in K]: string }
        : {}

/**
 * The params of a path string: `'/users/:id/posts/:post'` gives `{ id: string; post: string }`.
 * Only a whole segment starting with `:` is a param, as in `match`; a last `:id?` gives an optional `id`
 * and a last `*path` gives `path` (optional for `*path?`).
 */
export type Params<P extends string> = string extends P
  ? Record<string, string>
  : P extends `${infer Head}/${infer Rest}`
    ? Segment<Head> & Params<Rest>
    : Segment<P>

/** A route table: route names to path strings. Declare it with `routes` to keep the paths literal. */
export type RouteTable = { readonly [name: string]: string }

/** Identity that keeps the table's path strings literal so `Params` can read them. */
export const routes = <const T extends RouteTable>(table: T): T => table

/** A matched route: its table name, path string, params and the pathname it matched. */
export interface Match<T extends RouteTable = RouteTable, K extends keyof T & string = keyof T & string> {
  readonly name: K
  readonly path: T[K]
  readonly params: Params<T[K]>
  readonly pathname: string
  /** The query string, with its `?` (or `''`). Loaders see only `pathname`: a page reads this, a loader does not. */
  readonly search: string
}

/** The matched route, provided around the page by `routeLayer`. */
export class Route extends Context.Service<Route, Match>()('@sleekstack/router/Route') {}

/** Path segments without the leading and trailing slash (none for the root); internal empty segments are kept. */
export const segments = (s: string) => {
  const trimmed = s.replace(/^\/|\/$/g, '')
  return trimmed === '' ? [] : trimmed.split('/')
}

const decode = (segment: string): string | undefined => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return undefined
  }
}

const isOptional = (p: string) => p.startsWith(':') && p.endsWith('?')
const isSplat = (p: string) => p.startsWith('*')

/**
 * The params of `pattern` segments matched against decoded `actual` segments with `match`'s rules, or `undefined`
 * when they do not match. Both are `segments` of a path; `match` decodes `actual` first.
 */
export const bind = (pattern: string[], actual: string[]): Record<string, string> | undefined => {
  const last = pattern[pattern.length - 1] ?? ''
  const tail = isOptional(last) || isSplat(last) ? last : undefined
  const head = tail === undefined ? pattern : pattern.slice(0, -1)
  if (head.some((p) => isOptional(p) || isSplat(p)) || actual.length < head.length) return undefined
  const params: Record<string, string> = Object.create(null)
  const one = (p: string, a: string) => {
    if (!p.startsWith(':')) return p === a
    params[p.slice(1)] = a
    return a !== ''
  }
  if (!head.every((p, i) => one(p, actual[i]!))) return undefined
  const rest = actual.slice(head.length)
  if (tail === undefined) return rest.length === 0 ? params : undefined
  if (isSplat(tail)) {
    // `*name?` also matches nothing, leaving `name` absent.
    if (rest.length === 0 && tail.endsWith('?')) return params
    if (rest.length === 0 || rest.includes('')) return undefined
    params[tail.slice(1).replace(/\?$/, '')] = rest.join('/')
    return params
  }
  if (rest.length === 0) return params
  return rest.length === 1 && one(tail.slice(0, -1), rest[0]!) ? params : undefined
}

/**
 * The first route (in table order) whose path matches `pathname` segment by segment; `:name` matches one
 * non-empty segment. As the last segment only, `:name?` also matches the path without it (`name` absent) and
 * `*name` matches one or more non-empty segments, joined with `/`, and `*name?` zero or more; any of them elsewhere
 * never matches.
 * `pathname` segments are percent-decoded one by one (`%2F` stays in its segment); a malformed escape matches
 * no route. `search` is the query string the match carries.
 */
export const match = <T extends RouteTable>(table: T, pathname: string, search = ''): Option.Option<Match<T>> => {
  const actual = segments(pathname).map(decode)
  if (actual.some((a) => a === undefined)) return Option.none()
  for (const name of Object.keys(table)) {
    const params = bind(segments(table[name]!), actual as string[])
    if (params) return Option.some({ name, path: table[name], params, pathname, search } as Match<T>)
  }
  return Option.none()
}

/**
 * `pattern` with each `:name` and `*name` (optional or not) replaced by its param, each segment percent-encoded again.
 * shortcut: a splat's `%2F` inside a segment comes out as `/` (the router joins decoded segments); keep raw segments if
 * a caller ever needs it.
 */
export const fill = (pattern: string, params: Readonly<Record<string, string>>) =>
  pattern.replace(/[:*](\w+)\??/g, (_, name: string) =>
    (params[name] ?? '').split('/').map(encodeURIComponent).join('/'),
  )

/** Provides `m` as the `Route` service around a page and its loaders. */
export const routeLayer = (m: Match<any, any>): Layer.Layer<Route> => Layer.succeed(Route, m as Match)

export { Link } from './link.js'
export type { LinkProps } from './link.js'
export { loader, Loaders, useLoader } from './loader.js'
export type { Loader } from './loader.js'
export { NotFound, notFound, onPageShown, Redirect, redirect, router } from './resolve.js'
export type { Router } from './resolve.js'
export { ErrorBoundary, Retry } from './boundary.js'
export { MetadataHead } from './metadata.js'
export { absoluteUrl, Base, Locale, SiteOrigin, stripBase, withBase } from './base.js'
export { Slot, Slots } from './slots.js'
export type { Intercept } from './slots.js'
export type { Metadata, MetadataExport } from './metadata.js'
export type { ErrorProps } from './boundary.js'
export { HEAD_HEADER, handle, revalidateOf, staticPaths, withPageRewrite } from './server.js'
export { startRouter } from './history.js'
export type { Navigation } from './history.js'
