import { streamScriptHash } from '@sleekstack/ui'
/** Cross-origin access to the paths under one prefix (CORS). */
export interface CorsOptions {
  /** The path prefix it applies to, such as `/api/`. */
  readonly path: string
  /** The origins allowed: `'*'` for any, else the exact origins (`https://app.example`). */
  readonly origin: '*' | ReadonlyArray<string>
  /** The request headers a cross-origin call may send. Default `Content-Type` and `Authorization`. */
  readonly headers?: ReadonlyArray<string>
  /** Whether a call from an allowed origin may carry cookies. Never with `origin: '*'`. Default false. */
  readonly credentials?: boolean
  /** How long a browser may cache a preflight answer, in seconds. Default 600. */
  readonly maxAge?: number
}

/** The paths' CORS options for `pathname`: the first whose prefix it starts with. */
export const corsFor = (cors: ReadonlyArray<CorsOptions>, pathname: string) =>
  cors.find((c) => pathname.startsWith(c.path))

/** The CORS headers for `request`, empty when its origin is not allowed (the browser then refuses the answer). */
const corsHeaders = (cors: CorsOptions, request: Request): Record<string, string> => {
  const origin = request.headers.get('origin')
  if (origin === null) return {}
  if (cors.origin === '*' && !cors.credentials) return { 'access-control-allow-origin': '*' }
  if (cors.origin === '*' || !cors.origin.includes(origin)) return {}
  return {
    'access-control-allow-origin': origin,
    vary: 'Origin',
    ...(cors.credentials && { 'access-control-allow-credentials': 'true' }),
  }
}

/**
 * Whether `cors` lets `request`'s origin write across sites: its `Origin` is one the options list, or any with `'*'`.
 * Only such a write skips the cross-site write check on a CORS path.
 */
export const corsAllows = (cors: CorsOptions, request: Request) => {
  const origin = request.headers.get('origin')
  return origin !== null && (cors.origin === '*' || cors.origin.includes(origin))
}

/** Whether `request` is a CORS preflight: `OPTIONS` naming the method it is for. */
export const isPreflight = (request: Request) =>
  request.method === 'OPTIONS' && request.headers.has('access-control-request-method')

/** The answer to a preflight: 204, with the allowed methods and headers when the origin is allowed. */
export const preflight = (cors: CorsOptions, request: Request) => {
  const allowed = corsHeaders(cors, request)
  if (!allowed['access-control-allow-origin']) return new Response(null, { status: 204 })
  return new Response(null, {
    status: 204,
    headers: {
      ...allowed,
      'access-control-allow-methods': 'GET, HEAD, POST, PUT, PATCH, DELETE',
      'access-control-allow-headers': (cors.headers ?? ['Content-Type', 'Authorization']).join(', '),
      'access-control-max-age': String(cors.maxAge ?? 600),
    },
  })
}

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Whether `request` is a cross-site write a browser was tricked into sending (CSRF): an unsafe method whose
 * `Sec-Fetch-Site` is not `same-origin` or `none`, or, without it, whose `Origin` is another origin. A client that
 * sends neither (curl, a server) is not a browser and passes.
 */
export const isCrossSiteWrite = (request: Request) => {
  if (SAFE.has(request.method.toUpperCase())) return false
  const site = request.headers.get('sec-fetch-site')
  if (site !== null) return site !== 'same-origin' && site !== 'none'
  const origin = request.headers.get('origin')
  return origin !== null && origin !== new URL(request.url).origin
}

/**
 * The Content Security Policy `start` sends by default in production: the app's own origin only, plus the one inline
 * script a streamed page runs per boundary, allowed by its hash.
 */
export const defaultContentSecurityPolicy = `default-src 'self'; script-src 'self' ${streamScriptHash}; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'`

/**
 * `response` with the security headers it does not set itself: `nosniff`, a strict referrer policy, no framing, the
 * opener isolated, HSTS over https, the Content Security Policy `csp` when given, and the CORS headers when `cors`
 * applies.
 */
export const secured = (
  response: Response,
  request: Request,
  csp: string | undefined,
  cors: CorsOptions | undefined,
): Response => {
  const headers = new Headers(response.headers)
  const set = (name: string, value: string) => headers.has(name) || headers.set(name, value)
  set('x-content-type-options', 'nosniff')
  set('referrer-policy', 'strict-origin-when-cross-origin')
  set('x-frame-options', 'DENY')
  set('cross-origin-opener-policy', 'same-origin')
  if (new URL(request.url).protocol === 'https:')
    set('strict-transport-security', 'max-age=31536000; includeSubDomains')
  if (csp) set('content-security-policy', csp)
  if (cors)
    for (const [name, value] of Object.entries(corsHeaders(cors, request)))
      name === 'vary' ? headers.append(name, value) : set(name, value)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}
