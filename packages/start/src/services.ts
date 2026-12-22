import { FormReturn, type FormFeedback } from './client.js'
import { Cause, Context, Data, Effect, Layer, Option } from 'effect'

/** The incoming request, read-only: method, url and headers. Its body belongs to the stage that answers it. */
export class Request extends Context.Service<Request, globalThis.Request>()('@sleekstack/start/Request') {}

/**
 * Sends a request through the app itself, as if it had arrived from outside, and answers its response: the OpenAPI
 * reader sends a request from its page this way. It runs the whole app, Middleware and security checks included.
 */
export class Dispatch extends Context.Service<Dispatch, (request: globalThis.Request) => Promise<Response>>()(
  '@sleekstack/start/Dispatch',
) {}

/** File bytes and metadata supplied by the request's multipart reader. */
export interface RequestUpload {
  readonly name: string
  readonly type: string
  readonly extension: string
  readonly data: Uint8Array
}

/** Only the multipart reader can supply a file to a wire call. */
export const CheckedUpload = Context.Reference<RequestUpload | undefined>('@sleekstack/start/CheckedUpload', {
  defaultValue: () => undefined,
})

/** `Set-Cookie` attributes. */
export interface CookieOptions {
  readonly path?: string
  readonly domain?: string
  readonly maxAge?: number
  readonly expires?: Date
  readonly httpOnly?: boolean
  readonly secure?: boolean
  readonly sameSite?: 'Strict' | 'Lax' | 'None'
}

/** A cookie name, value or attribute outside the cookie grammar (RFC 6265), refused instead of emitted. */
export class InvalidCookie extends Data.TaggedError('InvalidCookie')<{
  readonly name: string
  readonly part: 'name' | 'value' | 'path' | 'domain' | 'maxAge' | 'expires'
}> {}

/** The request's cookies; `set` and `delete` become `Set-Cookie` headers on the response. */
export interface CookieJar {
  /** The cookie's value: the request's, or this request's latest `set`. */
  readonly get: (name: string) => string | undefined
  readonly set: (name: string, value: string, options?: CookieOptions) => Effect.Effect<void, InvalidCookie>
  readonly delete: (
    name: string,
    options?: Pick<CookieOptions, 'path' | 'domain'>,
  ) => Effect.Effect<void, InvalidCookie>
}

/** The request's cookies, readable and settable; the response carries what was set. */
export class Cookies extends Context.Service<Cookies, CookieJar>()('@sleekstack/start/Cookies') {}

/** A status given to `ResponseStatus.set` that is not an integer from 200 to 599: a programmer error, so a defect. */
export class InvalidStatus extends Data.TaggedError('InvalidStatus')<{ readonly status: number }> {}

/**
 * The status of a Controller's answer: `yield* ResponseStatus.set(201)`. The default is 200, or 204 for `void`. Only
 * a Controller's HTTP face reads it: the Server Service wire and the pages ignore it, and so does a
 * Controller answer that is a `Response` or that `wrap` maps from a failure. A status that is not an integer from 200
 * to 599 dies with `InvalidStatus`.
 */
export class ResponseStatus extends Context.Service<
  ResponseStatus,
  { readonly set: (status: number) => Effect.Effect<void> }
>()('@sleekstack/start/ResponseStatus') {
  /** Sets the answer's status: `yield* ResponseStatus.set(201)`. */
  static readonly set = (status: number): Effect.Effect<void, never, ResponseStatus> =>
    ResponseStatus.use((s) => s.set(status))
}

/**
 * The client's address: the last `X-Forwarded-For` entry, the one the server or the closest proxy adds (an earlier one
 * is whatever the client sent). Undefined outside a request or without the header.
 */
export const clientAddress: Effect.Effect<string | undefined> = Effect.map(Effect.serviceOption(Request), (request) =>
  Option.isSome(request)
    ? request.value.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || undefined
    : undefined,
)

/** The request's queue of work for after its response: what `after` adds to. */
export class After extends Context.Service<After, { readonly add: (run: () => void) => void }>()(
  '@sleekstack/start/After',
) {}

/**
 * Runs `work` once the request's response is ready: the answer never waits for it, and a failure is logged, never the
 * answer's. It keeps the services and log context it was called with. Outside a request it starts at once. Work that
 * must survive a restart is a job (`@sleekstack/jobs`), which `work` may queue.
 */
export const after = <E, R>(work: Effect.Effect<void, E, R>): Effect.Effect<void, never, R> =>
  Effect.flatMap(Effect.context<R>(), (runtime) => {
    const run = () =>
      void Effect.runForkWith(runtime)(
        Effect.catchCause(work, (cause) =>
          Cause.hasInterruptsOnly(cause) ? Effect.void : Effect.logError('after() failed', cause),
        ),
      )
    return Effect.map(Effect.serviceOption(After), (queue) => (Option.isSome(queue) ? queue.value.add(run) : run()))
  })

/** The services `start` provides to every stage of a request. */
export type RequestServices = Request | Cookies | ResponseStatus | After | Dispatch

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/
const VALUE = /^(?:[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*|"[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*")$/
// A path: any printable character but `;`.
const PATH = /^[\x20-\x3A\x3C-\x7E]*$/
// A domain: dot-separated host labels, an optional leading dot.
const DOMAIN = /^\.?[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$/

const parse = (header: string | null): Map<string, string> => {
  const jar = new Map<string, string>()
  for (const pair of header?.split(';') ?? []) {
    const i = pair.indexOf('=')
    if (i === -1) continue
    const name = pair.slice(0, i).trim()
    if (name && !jar.has(name)) jar.set(name, pair.slice(i + 1).trim())
  }
  return jar
}

const serialize = (name: string, value: string, o: CookieOptions): Effect.Effect<string, InvalidCookie> => {
  const bad = !TOKEN.test(name)
    ? 'name'
    : !VALUE.test(value)
      ? 'value'
      : o.path !== undefined && !PATH.test(o.path)
        ? 'path'
        : o.domain !== undefined && !DOMAIN.test(o.domain)
          ? 'domain'
          : o.maxAge !== undefined && !Number.isInteger(o.maxAge)
            ? 'maxAge'
            : o.expires !== undefined && Number.isNaN(o.expires.getTime())
              ? 'expires'
              : undefined
  if (bad) return Effect.fail(new InvalidCookie({ name, part: bad }))
  let s = `${name}=${value}`
  if (o.path !== undefined) s += `; Path=${o.path}`
  if (o.domain !== undefined) s += `; Domain=${o.domain}`
  if (o.maxAge !== undefined) s += `; Max-Age=${o.maxAge}`
  if (o.expires) s += `; Expires=${o.expires.toUTCString()}`
  if (o.httpOnly) s += '; HttpOnly'
  if (o.secure) s += '; Secure'
  if (o.sameSite) s += `; SameSite=${o.sameSite}`
  return Effect.succeed(s)
}

/** One request's services and what they add to its response. */
export const requestServices = (
  request: globalThis.Request,
  dispatch: (request: globalThis.Request) => Promise<Response> = () =>
    Promise.reject(new Error('Dispatch is served by start')),
) => {
  let feedback: { method: string; value: FormFeedback } | undefined
  const values = parse(request.headers.get('cookie'))
  const setCookies = new Map<string, string>()
  let attemptedCookie = false
  const write = (name: string, value: string | undefined, options: CookieOptions) =>
    Effect.suspend(() => {
      attemptedCookie = true
      return serialize(name, value ?? '', options)
    }).pipe(
      Effect.map((line) => {
        // One line per cookie: a name at another path or domain is another cookie.
        setCookies.set(`${name};${options.path ?? ''};${options.domain ?? ''}`, line)
        if (value === undefined) values.delete(name)
        else values.set(name, value)
      }),
    )
  const jar: CookieJar = {
    get: (name) => values.get(name),
    set: (name, value, options = {}) => write(name, value, options),
    delete: (name, options = {}) => write(name, undefined, { ...options, maxAge: 0 }),
  }
  let status: number | undefined
  const later: Array<() => void> = []
  const setStatus = (n: number) =>
    Number.isInteger(n) && n >= 200 && n <= 599
      ? Effect.sync(() => void (status = n))
      : Effect.die(new InvalidStatus({ status: n }))
  return {
    jar,
    setFeedback: (method: string, value: FormFeedback) => {
      feedback = { method, value }
    },
    layer: Layer.succeedContext(
      Context.make(Request, request).pipe(
        Context.add(Cookies, jar),
        Context.add(FormReturn, (method) => (feedback?.method === method ? feedback.value : undefined)),
        Context.add(ResponseStatus, { set: setStatus }),
        Context.add(After, { add: (run) => void later.push(run) }),
        Context.add(Dispatch, dispatch),
      ),
    ),
    /** Starts the `after` work, on a later turn than the one the response is returned on. */
    runAfter: (): void => void (later.length && setTimeout(() => later.splice(0).forEach((run) => run()))),
    hasCookieWrites: () => attemptedCookie,
    /** The status set through `ResponseStatus`, if any. */
    status: (): number | undefined => status,
    /** `response` with the `Set-Cookie` lines added. */
    finish: (response: Response): Response => {
      if (setCookies.size === 0) return response
      const out = new Headers(response.headers)
      for (const line of setCookies.values()) out.append('set-cookie', line)
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: out })
    },
  }
}
