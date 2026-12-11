import type { Effect } from 'effect'

/**
 * What middleware decides for a request: a `Response` answers it as is (a redirect, say); otherwise it goes on to the
 * Server Services, Controllers and pages, at `rewrite` (a path on this origin) when given, and `headers` are added to
 * whatever answers it. Nothing returned goes on unchanged.
 */
export type MiddlewareResult = Response | { readonly rewrite?: string; readonly headers?: HeadersInit } | void

/**
 * A root `middleware.ts`'s default export: runs before HTTP routing, on every request, in the request's scope, so it
 * can read cookies and the session through the app's services.
 */
export type Middleware<R = any> = (request: Request) => Effect.Effect<MiddlewareResult, never, R>

/** Types a middleware function; identity at runtime. */
export const middleware = <R>(run: Middleware<R>): Middleware<R> => run

/** A `302` to `to`, a path on this origin or a URL. */
export const redirectResponse = (to: string, status: 301 | 302 | 303 | 307 | 308 = 302): Response =>
  new Response(null, { status, headers: { location: to } })

/** `response` with `headers` set on it, copied when its own headers are immutable. */
export const withHeaders = (response: Response, headers: HeadersInit | undefined): Response => {
  if (!headers) return response
  const out = new Response(response.body, response)
  new Headers(headers).forEach((value, name) => out.headers.set(name, value))
  return out
}
