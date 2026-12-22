import { match, stripBase } from '@sleekstack/router'
import { Effect, Option } from 'effect'
import type { Gen } from './class.js'
import { type AsEffect, asEffect } from './gen.js'

/**
 * What middleware decides for a request: a `Response` answers it as is (a redirect, say); otherwise it goes on to the
 * Server Services, Controllers and pages, at `rewrite` (a path on this origin) when given, and `headers` are added to
 * whatever answers it. Nothing returned goes on unchanged.
 */
export type MiddlewareResult =
  | Response
  | {
      readonly rewrite?: string
      readonly headers?: HeadersInit
      /** Protect only the outgoing response, leaving anonymous Shared page eligibility unchanged. */
      readonly privateResponse?: boolean
    }
  | void

/**
 * A root `middleware.ts`'s default export. Runs in the request scope before HTTP routing.
 * `base` is the configured base of the routed request, or the empty string. Forward it when composing Middleware.
 */
export type Middleware<R = any> = (request: Request, base?: string) => Effect.Effect<MiddlewareResult, never, R>

/** What `middleware` takes: a function returning an Effect, or a `function*` yielding Effects. */
type MiddlewareBody = (
  request: Request,
  base?: string,
) => Effect.Effect<MiddlewareResult, never, any> | Gen<MiddlewareResult, never, any>

/**
 * `run` as `Middleware`, a `function*` run as `Effect.gen` runs it. With `paths`, it runs once if any router pattern
 * matches the routed pathname without its base; omit `paths` for all paths, `[]` matches none.
 */
export const middleware = <F extends MiddlewareBody>(
  run: F,
  options?: { readonly paths?: readonly string[] },
): Middleware<Effect.Services<AsEffect<ReturnType<F>>>> => {
  const paths = options?.paths
  const body: Middleware = (request, base) => asEffect(() => run(request, base) as Effect.Effect<MiddlewareResult>)
  if (!paths) return body
  return (request, base = '') => {
    const path = stripBase(base, new URL(request.url).pathname)
    return path !== undefined && paths.some((pattern) => Option.isSome(match({ rule: pattern }, path)))
      ? body(request, base)
      : Effect.void
  }
}

/** A `302` to `to`, a path on this origin or a URL. */
export const redirectResponse = (to: string, status: 301 | 302 | 303 | 307 | 308 = 302): Response =>
  new Response(null, { status, headers: { location: to } })

/** `response` with `headers` set on it, copied when its own headers are immutable. */
export const withHeaders = (response: Response, headers: HeadersInit | undefined): Response => {
  if (!headers) return response
  const out = new Response(response.body, response)
  new Headers(headers).forEach((value, name) => {
    if (name === 'vary') out.headers.append(name, value)
    else out.headers.set(name, value)
  })
  return out
}
