import {
  HEAD_HEADER,
  handle,
  type Loaders,
  Locale,
  SiteOrigin,
  match,
  NotFound,
  Redirect,
  revalidateOf,
  type Router,
  type RouteTable,
  staticPaths,
  stripBase,
  withBase,
  withPageRewrite,
} from '@sleekstack/router'
import { configureRuntime, runEffect } from '@sleekstack/runtime'
import { Cause, Config, Context, Effect, Exit, Layer, LogLevel, Option, References, Schema } from 'effect'
import { createHash, randomUUID } from 'node:crypto'
import { type FormFeedback, PublicOrigin, PublicValues } from './client.js'
import type { DiscoveredApp, FormFeedbackRule } from './app.js'
import { matchController, NotFoundPage, serveController } from './controller.js'
import { type LocaleDomains, localeRedirect, resolveDomains } from './localeDomains.js'
import { asEffect } from './gen.js'
import { type Middleware, type MiddlewareResult, withHeaders } from './middleware.js'
import {
  type PageCacheOptions,
  pageKey,
  pageTag,
  type PreparationFailure,
  privateOutput,
  sharedPage,
  signedIn,
  validateStore,
} from './pageCache.js'
import { applyRuleHeaders, firstMatch, type HeaderRule, headersFor, type PathRule, type RedirectRule } from './rules.js'
import { type MultipartMethod, registry } from './serverFn.js'
import type { ServerServiceEntry } from './service.js'
import {
  type CorsOptions,
  corsFor,
  defaultContentSecurityPolicy,
  corsAllows,
  isCrossSiteWrite,
  isPreflight,
  preflight,
  secured,
} from './security.js'
import { type CookieJar, Cookies, requestServices } from './services.js'
import { BODY_LIMIT, endpoint, formEndpoint, formPrefix } from './wire.js'

/** What `start` takes: the page router and the Server Service registry (`virtual:sleek/server-registry`). */
export interface StartOptions<T extends RouteTable = RouteTable, RP = any> {
  /** The page router. Default: the discovered app's; with neither, every page answers 404. */
  readonly router?: Router<T, RP>
  /** The deployment snapshot from resolvePublicValues. Only transfer is sent to browsers. */
  readonly publicValues?: {
    readonly values: Readonly<Record<string, string>>
    readonly transfer: Readonly<Record<string, string>>
  }
  /**
   * The Server Services (the generated registry), each method served at `POST /_sleek/fn/<Tag id>.<method>`. An entry
   * the discovered app also carries registers once.
   */
  readonly services?: ReadonlyArray<ServerServiceEntry>
  /** Multipart-only methods, keyed by registered Server Service method id. An RPC File's `options` export sets them by method name instead. */
  readonly multipart?: Readonly<Record<string, MultipartMethod>>
  /**
   * Private, single-use returns keyed by registered Server Service method id. An RPC File's `options` export sets them
   * by method name instead.
   */
  readonly formFeedback?: Readonly<Record<string, FormFeedbackRule>>
  /**
   * Cross-origin access (CORS) to the paths under each prefix, for a public API called from other sites. Those paths
   * skip the cross-site write check, so they must not authenticate by cookie.
   */
  readonly cors?: ReadonlyArray<CorsOptions>
  /**
   * The `Content-Security-Policy` sent in production. Default `defaultContentSecurityPolicy` (the app's own origin only); `false` sends
   * none. None is sent in dev, where Vite injects inline styles and an HMR socket.
   */
  readonly contentSecurityPolicy?: string | false
  /** The largest request body an RPC call or a Controller reads, in bytes; past it 413. Default 1 MiB. */
  readonly bodyLimit?: number
  /** Runs before HTTP routing (`Middleware`). Default: the discovered app's root `middleware.ts`. */
  readonly middleware?: Middleware
  /** Paths answered with a redirect, before middleware; the first matching rule wins. */
  readonly redirects?: ReadonlyArray<RedirectRule>
  /** Paths routed as another path on this origin, after redirects and before middleware; the first match wins. */
  readonly rewrites?: ReadonlyArray<PathRule>
  /** Headers added to the answers for matching paths (by the path requested), redirects included. */
  readonly headers?: ReadonlyArray<HeaderRule>
  /**
   * Shares the signed-out render of each page with `revalidate` or `staticParams` between visitors, in the app's cache.
   * Default: none.
   */
  readonly pageCache?: PageCacheOptions
  /**
   * The paths pages may sit under (`['/de']` for a locale segment): a page request under one is routed without it,
   * and its page reads it as the router's `Base`. Default: none.
   */
  readonly bases?: ReadonlyArray<string>
  /** HTTPS origins by locale. Mapped pages have no Base. */
  readonly localeDomains?: LocaleDomains
  /**
   * The site's public origin (`https://conduit.example`), read by pages as the router's `SiteOrigin` to make Metadata
   * URLs absolute. With `localeDomains` each page uses its locale's domain instead. Default the request's origin.
   */
  readonly origin?: string
}

/** Whether a localized path was stored, or why preparation or commit failed. */
export type PrerenderOutcome =
  | { readonly path: string; readonly status: 'stored' }
  | { readonly path: string; readonly status: 'failed'; readonly reason: PreparationFailure | 'invalidated' }

type ExportPage = { path: string } & (
  | { status: 'prepared'; neutralPath: string; response: Response }
  | { status: 'unsupported'; reason: 'guarded' | 'dynamic' | 'query' | 'unknown' | 'unprepared' }
  | { status: 'incomplete'; reason: 'private' | 'render-failed' }
)

/** The app `start` returns: a standard `fetch` handler. */
export interface Start {
  readonly localeDomains?: LocaleDomains
  readonly publicTransfer?: Readonly<Record<string, string>>
  readonly fetch: (request: globalThis.Request) => Promise<Response>
  /**
   * Renders every page's `staticParams` paths signed out, at `origin`, into the page cache, replacing what it held:
   * returns only the paths stored. Without `pageCache`, none.
   */
  readonly prerender: (origin?: string) => Promise<ReadonlyArray<string>>
  /** Fresh anonymous documents. Publish only the selected ready paths under their generation guard. */
  readonly prepareExport: (
    origin: string,
    paths: readonly string[],
  ) => Promise<{
    pages: readonly ExportPage[]
    publish: (paths: readonly string[], rename: () => boolean) => Promise<readonly string[] | 'write-failed'>
  }>
  /** One outcome per selected path. Discovery and configuration errors reject the call. */
  readonly prerenderReport: (origin?: string) => Promise<ReadonlyArray<PrerenderOutcome>>
}

const isControl = (e: unknown): e is Redirect | NotFound => e instanceof Redirect || e instanceof NotFound

const MISSING_APP =
  'sleekstack: start() found no discovered app (virtual:sleek/server-app). Add serverServices() from @sleekstack/ui-vite to the Vite config.'

/**
 * The app the Vite plugin discovered, imported on the first request, never at module load: its Controllers may import
 * `start` themselves.
 */
export const discover = (): Promise<DiscoveredApp> =>
  import('./discovered.js').then(({ default: app }) => {
    if (app) return app
    throw new Error(MISSING_APP)
  })

const digest = (proof: string) => createHash('sha256').update(proof).digest('hex')

type FeedbackRule = FormFeedbackRule & { readonly fields: readonly (readonly string[])[] }

const formReturns = (bases: readonly string[] = []) => {
  const rules: Record<string, FeedbackRule> = Object.create(null)
  const attempts = new Map<
    string,
    { method: string; path: string; proof: string; expires: number; value: FormFeedback }
  >()
  const cookie = (method: string) => `sleek-form-${method}`
  const attributes = (url: URL, path: string, maxAge: number) => ({
    path,
    maxAge,
    httpOnly: true,
    secure: url.protocol === 'https:',
    sameSite: 'Lax' as const,
  })
  /** Registers `method`'s rule; `fields` defaults to `input`'s top-level fields and the multipart `file` field. */
  const add = (method: string, rule: FormFeedbackRule, input?: Schema.Top, file?: string) => {
    for (const base of ['', ...bases])
      for (const path of [withBase(base, rule.path), withBase(base, rule.next)]) {
        if (!/^\/(?!\/)[^?#;\\\s]*$/.test(path) || new URL(path, 'https://local').pathname !== path)
          throw new TypeError('Expected a local form path')
      }
    const keys = input && 'fields' in input ? Object.keys(input.fields as object) : []
    rules[method] = { ...rule, fields: rule.fields ?? [...(file ? [file] : []), ...keys].map((k) => [k]) }
  }
  const has = (method: string) => Object.hasOwn(rules, method)
  // A cookie scoped to the return page is not sent to the POST endpoint.
  const writeProof = (jar: CookieJar, url: URL, method: string, path: string, proof: string) =>
    Effect.forEach(
      [path, formPrefix + method],
      (scope) => jar.set(cookie(method), proof, attributes(url, scope, proof ? 120 : 0)),
      { discard: true },
    ).pipe(Effect.orDie)
  const bind = (method: string, request: Request) => {
    const rule = Object.hasOwn(rules, method) ? rules[method] : undefined
    if (!rule) return undefined
    const url = new URL(request.url)
    // The Base must be known before reading the body: an upload can fail before any text field arrives.
    const requested = url.searchParams.getAll('base')
    const base = requested.length === 1 ? (bases.find((b) => b === requested[0]) ?? '') : ''
    const returnPath = withBase(base, rule.path)
    return {
      project: rule.project,
      finish: (feedback?: FormFeedback) =>
        Effect.gen(function* () {
          const jar = yield* Cookies
          const previous = jar.get(cookie(method))
          const priorDigest = previous && digest(previous)
          const now = Date.now()
          for (const [id, attempt] of attempts) {
            if (attempt.expires <= now || (attempt.method === method && attempt.proof === priorDigest))
              attempts.delete(id)
          }
          let location = withBase(base, rule.next)
          const proof = feedback ? randomUUID() : ''
          if (feedback) {
            const id = randomUUID()
            const issues: FormFeedback['issues'][number][] = []
            const { reason, retryAfter } = feedback
            const refusal = reason === 'TooManyRequests' || reason === 'Unauthorized' || reason === 'Forbidden'
            for (const issue of feedback.issues) {
              const path = rule.fields.find(
                (p) => p.length === issue.path.length && p.every((key, i) => key === issue.path[i]),
              )
              if (
                path &&
                [
                  'missing',
                  'blank',
                  'invalid',
                  'duplicate',
                  'taken',
                  'empty',
                  'wrong-type',
                  'malformed',
                  'file-limit',
                  'body-limit',
                ].includes(issue.reason)
              )
                issues.push({ path, reason: issue.reason })
            }
            const value: FormFeedback = refusal
              ? {
                  issues: [],
                  reason,
                  ...(reason === 'TooManyRequests' && Number.isSafeInteger(retryAfter) && { retryAfter: retryAfter! }),
                }
              : issues.length && issues.length === feedback.issues.length
                ? { issues }
                : { issues: [], reason: 'Failure' }
            if (attempts.size >= 1024) attempts.delete(attempts.keys().next().value!)
            attempts.set(id, { method, path: returnPath, proof: digest(proof), expires: Date.now() + 120000, value })
            location = `${returnPath}?attempt=${id}`
          }
          yield* writeProof(jar, url, method, returnPath, proof)
          return new Response(null, { status: 303, headers: { location, 'cache-control': 'private, no-store' } })
        }),
    }
  }
  const take = (url: URL, services: ReturnType<typeof requestServices>) =>
    Effect.gen(function* () {
      const id = url.searchParams.get('attempt')
      if (!id || url.search !== `?attempt=${id}`) return
      const attempt = attempts.get(id)
      if (!attempt || attempt.path !== url.pathname || attempt.expires <= Date.now()) return
      const name = cookie(attempt.method)
      const proof = services.jar.get(name)
      if (!proof || digest(proof) !== attempt.proof) return
      attempts.delete(id)
      services.setFeedback(attempt.method, attempt.value)
      yield* writeProof(services.jar, url, attempt.method, attempt.path, '')
    })
  return { add, has, bind, take }
}

const sink = (cause: Cause.Cause<unknown>) => console.error(Cause.pretty(cause))

/**
 * Where the dev server (`serverServices()` of `@sleekstack/ui-vite`) puts its error page maker: the HTML that shows an
 * error in the browser, with its file and line. Absent outside dev.
 */
const DEV_ERROR_PAGE = Symbol.for('@sleekstack/start/devErrorPage')

// Private Effect context key shared with the router's ErrorBoundary, not an app service.
const boundaryDefect = Context.Service<(cause: Cause.Cause<unknown>) => void>('@sleekstack/router/BoundaryDefect')

type DevPage = ((error: unknown) => string) & { late?: (error: unknown) => string | undefined }
const devPage = () =>
  process.env.NODE_ENV === 'production' ? undefined : (globalThis as { [DEV_ERROR_PAGE]?: DevPage })[DEV_ERROR_PAGE]

/** A 500 showing `error` in the browser, as a page the document wrapper wraps: in dev only, else undefined. */
const devErrorPage = (error: unknown, status = 500): Response | undefined => {
  const page = devPage()?.(error)
  return page === undefined
    ? undefined
    : new Response(page, { status, headers: { 'content-type': 'text/html; charset=utf-8', [HEAD_HEADER]: '' } })
}
/** The minimum log level: `LOG_LEVEL` (`all`, `trace`, `debug`, `info`, `warn`, `error`, `fatal`, `off`), default `info`. */
const logLevel = Layer.unwrap(
  Effect.gen(function* () {
    const name = (yield* Effect.orDie(Config.withDefault(Config.String('LOG_LEVEL'), 'info'))).toLowerCase()
    const level = LogLevel.values.find((l) => l.toLowerCase() === (name === 'off' ? 'none' : name))
    if (!level) return yield* Effect.die(new Error(`LOG_LEVEL "${name}" is not a log level`))
    return Layer.succeed(References.MinimumLogLevel, level)
  }),
)

/** The status a request answered with: its `Response`'s, else 302 for a `Redirect`, 404 for a `NotFound`, else 500. */
const statusOf = (exit: Exit.Exit<Response, unknown>) =>
  Exit.match(exit, {
    onSuccess: (response) => response.status,
    onFailure: (cause) => {
      const error = Cause.squash(cause)
      return error instanceof Redirect ? 302 : error instanceof NotFound ? 404 : 500
    },
  })

/**
 * `program` as one request: in a server span `<METHOD> <path>` (exported when a tracer such as `tracing()` from
 * `@sleekstack/observability` is provided), logged at `Info` with its status and duration when it ends.
 */
const observed = <R>(program: Effect.Effect<Response, unknown, R>, request: globalThis.Request, pathname: string) =>
  program.pipe(
    Effect.onExit((exit) => Effect.logInfo(`${request.method} ${pathname} ${statusOf(exit)}`)),
    Effect.withLogSpan('request'),
    Effect.withSpan(`${request.method} ${pathname}`, {
      kind: 'server',
      attributes: { 'http.request.method': request.method, 'url.path': pathname },
    }),
  )

/**
 * The server entry. It configures the runtime over the discovered Layer Files and generated Server Services on the
 * first request, and `fetch` answers each request in one Request Scope: a Server Service call, else the first
 * Controller matching the path, else the router's page (an unmatched path is its not-found page with 404). A defect
 * or unhandled failure is logged and answers an empty 500. Each request is logged at `Info` with its status and
 * duration, in a server span; `LOG_LEVEL` sets the minimum level. Every answer carries the security headers (and the
 * CORS ones on a `cors` path), and a cross-site write elsewhere is refused with 403 before it runs.
 *
 * The discovered app is `virtual:sleek/server-app`, served by `serverServices()` from `@sleekstack/ui-vite`.
 */
export const start = <const T extends RouteTable, RP = never>(options: StartOptions<T, RP> = {}): Start => {
  const domains = options.localeDomains && resolveDomains(options.localeDomains, options.bases)
  const returns = formReturns(domains ? [] : options.bases)
  for (const [method, rule] of Object.entries(options.formFeedback ?? {})) returns.add(method, rule)
  const stale = options.pageCache?.stale ?? 0
  const configuredOrigin = options.pageCache?.origin ?? options.origin
  const pageOrigin = domains || configuredOrigin === undefined ? undefined : new URL(configuredOrigin).origin
  if (stale < 0 || !Number.isSafeInteger(stale * 1000))
    throw new RangeError('pageCache.stale must be nonnegative seconds representable in whole, safe milliseconds')
  let loaded:
    | Promise<{ app: DiscoveredApp; calls: (request: globalThis.Request) => ReturnType<ReturnType<typeof endpoint>> }>
    | undefined
  const load = () =>
    discover().then((app) => {
      const generated = (app.services ?? []).map((s) => s.entry)
      const listed = options.services ?? []
      const multipart = { ...options.multipart }
      for (const { entry, wrap, options: own } of app.services ?? [])
        for (const [name, method] of Object.entries(own ?? {})) {
          const schemas = Object.hasOwn(entry.methods, name) ? entry.methods[name] : undefined
          if (!schemas) throw new Error(`sleekstack: options name "${name}", which ${entry.tag.key} does not export.`)
          const id = `${entry.tag.key}.${name}`
          if (method.multipart && !Object.hasOwn(multipart, id)) {
            const { read } = method.multipart
            multipart[id] = { ...method.multipart, read: wrap ? (request) => wrap(read(request), request) : read }
          }
          if (method.formFeedback && !returns.has(id))
            returns.add(id, method.formFeedback, schemas.input, method.multipart?.field)
        }
      const functions = registry(
        [...listed, ...generated.filter((e) => !listed.some((o) => o.tag === e.tag))],
        multipart,
      )
      const limit = options.bodyLimit ?? BODY_LIMIT
      const call = endpoint(functions, limit)
      const form = formEndpoint(functions, limit, returns.bind)
      const calls = (request: globalThis.Request) =>
        Effect.flatMap(call(request), (response) => (response ? Effect.succeed(response) : form(request)))
      configureRuntime({
        // Requirements are untyped here: the generated code checks them.
        layer: Layer.merge(
          Layer.provideMerge(
            Layer.mergeAll(Layer.empty, ...(app.services ?? []).map((s) => s.layer)),
            app.layer ?? Layer.empty,
          ),
          logLevel,
        ) as unknown as Layer.Layer<never, unknown, never>,
        isControlFlow: isControl,
        onError: sink,
      })
      return { app, calls }
    })
  // Pages render on the request fiber's runtime: its services and FiberRefs.
  // The base a page path sits under and the path without it.
  const based = (pathname: string) => {
    if (domains) return { base: '', path: pathname }
    const base = (options.bases ?? []).find((b) => stripBase(b, pathname) !== undefined) ?? ''
    return { base, path: stripBase(base, pathname)! }
  }
  const pageRoute = (url: URL) => {
    const { path, base } = based(url.pathname)
    const locale = domains ? domains.byOrigin.get(url.origin) : base.slice(1) || 'en'
    return locale ? { path, base, locale } : undefined
  }
  const render = (
    router: Router,
    request: globalThis.Request,
    observer?: Pick<NonNullable<Parameters<typeof handle>[2]>, 'onCompletion' | 'onOutcome' | 'settle'>,
  ) =>
    Effect.flatMap(Effect.context<never>(), (runtime) =>
      Effect.promise(async () => {
        // Never decorate bytes destined for the shared copy.
        const late = !observer && request.method === 'GET' ? devPage()?.late : undefined
        const pending = late ? new Set<Cause.Cause<unknown>>() : undefined
        let failure: Cause.Cause<unknown> | undefined
        const onError = (cause: Cause.Cause<unknown>) => {
          if (!observer) sink(cause)
          failure ??= cause
          pending?.add(cause)
        }
        const context = options.publicValues ? Context.add(runtime, PublicValues, options.publicValues.values) : runtime
        const address = new URL(request.url)
        const response = await handle(router, request, {
          runtime: late ? Context.add(context, boundaryDefect, onError) : context,
          onError,
          ...observer,
          base: based(address.pathname).base,
          locale: domains?.byOrigin.get(address.origin),
          ...(pageOrigin && { origin: pageOrigin }),
        })
        if (!response.body) {
          if (!observer && response.status >= 500 && failure) return devErrorPage(Cause.squash(failure)) ?? response
          return response
        }
        if (!late || !pending) return response
        const body = response.body.pipeThrough(
          new TransformStream<Uint8Array, Uint8Array>({
            flush(controller) {
              if (request.signal.aborted || devPage()?.late !== late) return
              for (const cause of pending) {
                const marker = late(Cause.squash(cause))
                if (marker) controller.enqueue(new TextEncoder().encode(marker))
              }
            },
          }),
        )
        return new Response(body, response)
      }),
    )
  // A shared page renders with a signed-out request's own services: the visitor's cookies never reach it.
  const signedOutRender = (router: Router, url: URL, settle = false) =>
    Effect.gen(function* () {
      // The response body outlives the request fiber on a cold visit.
      const controller = new AbortController()
      const clean = new Request(url.origin + url.pathname + url.search, { signal: controller.signal })
      const own = requestServices(clean)
      let check = (_body: string) => false
      let streamed = false
      let successful = false
      const finish = () => {
        controller.abort()
        own.runAfter()
      }
      const rendered = yield* render(router, clean, {
        settle,
        onCompletion(verify, deferred) {
          check = verify
          streamed = deferred
        },
        onOutcome(state) {
          successful = state === 'complete'
        },
      }).pipe(
        Effect.provide(own.layer),
        Effect.onError(() => Effect.sync(finish)),
      )
      const response = own.finish(rendered)
      if (domains || options.pageCache?.prerenderLocales)
        response.headers.set('content-language', pageRoute(url)!.locale)
      return {
        response,
        streamed,
        complete: (body: string) => successful && check(body),
        hasCookieWrites: own.hasCookieWrites,
        status: own.status,
        finish,
      }
    })
  const page = (router: Router | undefined, request: globalThis.Request) => {
    const cache = options.pageCache
    if (!router) return Effect.succeed(new Response(null, { status: 404 }))
    if (!cache) return render(router, request)

    if (request.method !== 'GET') return render(router, request)
    const incoming = new URL(request.url)
    const url = pageOrigin ? new URL(pageOrigin + incoming.pathname + incoming.search) : incoming
    const route = pageRoute(url)
    if (!route) return render(router, request)
    return Effect.flatMap(revalidateOf(router, route.path), (revalidate) =>
      revalidate === undefined
        ? render(router, request)
        : Effect.flatMap(cache.cache, (store) =>
            sharedPage(store, url, route, revalidate, stale, signedOutRender(router, url), undefined, request.signal),
          ),
    )
  }
  const preparation = async (requestedOrigin?: string) => {
    const cache = options.pageCache
    if (!cache) return
    const { app } = await (loaded ??= load())
    const router = (options.router as Router | undefined) ?? app.router
    if (!router) return
    const origin = Option.getOrUndefined(
      Schema.decodeOption(PublicOrigin)(requestedOrigin ?? pageOrigin ?? 'http://localhost'),
    )
    if (domains && (!origin || !domains.byOrigin.has(origin))) return
    if (!origin || (pageOrigin && origin !== pageOrigin)) throw new Error('Invalid or conflicting prerender origin')
    const locale = domains?.byOrigin.get(origin)
    const locales = domains ? undefined : cache.prerenderLocales
    const bases = locales ? Object.values(locales) : ['']
    for (const [language, base] of Object.entries(locales ?? {})) {
      if (based(base || '/').base !== base || (base.slice(1) || 'en') !== language)
        throw new Error('prerenderLocales must match the configured bases')
    }
    const middleware = options.middleware ?? app.middleware
    const access = (url: URL, route: NonNullable<ReturnType<typeof pageRoute>>) =>
      Effect.gen(function* () {
        const input = { url, headers: new Headers() }
        const fields = headersFor(options.headers ?? [], input)
        if (fields.has('set-cookie')) return 'cookie' as const
        if (privateOutput(fields) || url.searchParams.has('attempt')) return 'incomplete' as const
        if (firstMatch(options.redirects ?? [], input) || firstMatch(options.rewrites ?? [], input))
          return 'non-200' as const
        if (middleware) {
          const clean = new Request(url)
          const own = requestServices(clean)
          const checked = yield* Effect.exit(
            asEffect(() => middleware(clean, route.base)).pipe(
              Effect.provide(own.layer),
              Effect.provideService(Locale, locale),
              Effect.ensuring(Effect.sync(own.runAfter)),
            ),
          )
          if (Exit.isFailure(checked)) return 'render' as const
          const decision = checked.value
          const headers = new Headers(decision?.headers)
          if (own.hasCookieWrites() || headers.has('set-cookie')) return 'cookie' as const
          if (decision instanceof Response || decision?.rewrite || (own.status() ?? 200) !== 200)
            return 'non-200' as const
          if (privateOutput(headers)) return 'incomplete' as const
        }
      })
    const enumerate = (name?: string) =>
      Effect.gen(function* () {
        const own = requestServices(new Request(origin))
        return yield* staticPaths(router, name).pipe(
          Effect.provide(own.layer),
          Effect.provideService(Locale, locale),
          Effect.ensuring(Effect.sync(own.runAfter)),
        )
      })
    return { origin, router, cache, locales, bases, access, enumerate }
  }
  const prepareExport: Start['prepareExport'] = async (requestedOrigin, paths) => {
    const setup = await preparation(requestedOrigin)
    if (!setup || (!domains && !pageOrigin)) throw new Error('Expected a configured export origin')
    const { origin, router, cache, bases, access, enumerate } = setup
    return runEffect(
      Effect.gen(function* () {
        const versions = (yield* cache.cache).pageVersions
        if (!versions?.publish || !versions.read || !versions.commit)
          throw new Error('Export requires guarded publication')
        const publish = versions.publish
        const revisions = new Map<string, Parameters<typeof publish>[0][number]>()
        const allowed = new Map<string, Set<string>>()
        const pages: ExportPage[] = []
        for (const path of paths) {
          const url = new URL(path, origin)
          const route = pageRoute(url)
          if (
            !route ||
            url.origin !== origin ||
            !path.startsWith('/') ||
            (domains && localeRedirect(url, domains.legacy))
          )
            throw new Error('Invalid export path')
          const prepareOne = Effect.gen(function* (): Effect.fn.Return<ExportPage, unknown, any> {
            if (url.search) return { path, status: 'unsupported', reason: 'query' }
            if (/\/(?:[:*][\w-]+|\[[^/]+\])(?:\/|$)/.test(route.path))
              return { path, status: 'unsupported', reason: 'dynamic' }
            const matched = match(router.table, route.path)
            if (Option.isNone(matched)) return { path, status: 'unsupported', reason: 'unknown' }
            const denied = yield* access(url, route)
            if (denied === 'non-200') return { path, status: 'unsupported', reason: 'guarded' }
            if (denied) return { path, status: 'incomplete', reason: denied === 'render' ? 'render-failed' : 'private' }
            const name = matched.value.name
            if (!allowed.has(name)) allowed.set(name, new Set(yield* enumerate(name)))
            if (!bases.includes(route.base) || !allowed.get(name)!.has(route.path))
              return { path, status: 'unsupported', reason: 'unprepared' }
            const { revision } = yield* versions.read(pageKey(url, route.locale), ['page', pageTag(route.path)])
            const attempt = yield* signedOutRender(router, url, true)
            try {
              const { response } = attempt
              const body = yield* Effect.promise(() => response.text())
              if (attempt.hasCookieWrites() || privateOutput(response.headers))
                return { path, status: 'incomplete', reason: 'private' }
              if (response.status !== 200 || (attempt.status() ?? 200) !== 200 || !attempt.complete(body))
                return { path, status: 'incomplete', reason: 'render-failed' }
              revisions.set(path, revision)
              return { path, status: 'prepared', neutralPath: route.path, response: new Response(body, response) }
            } finally {
              attempt.finish()
            }
          })
          const result = yield* Effect.exit(prepareOne)
          pages.push(Exit.isSuccess(result) ? result.value : { path, status: 'incomplete', reason: 'render-failed' })
        }
        return {
          pages,
          publish: (selected: readonly string[], rename: () => boolean) =>
            runEffect(
              publish(
                selected.map((path) => revisions.get(path)!),
                rename,
              ),
            ),
        }
      }),
    )
  }
  const prerenderReport = async (requestedOrigin?: string): Promise<readonly PrerenderOutcome[]> => {
    const setup = await preparation(requestedOrigin)
    if (!setup) return []
    const { origin, router, cache, locales, bases, access, enumerate } = setup
    const prepare = (url: URL, route: NonNullable<ReturnType<typeof pageRoute>>) =>
      Effect.gen(function* () {
        const denied = yield* access(url, route)
        if (denied) return denied
        const revalidate = yield* revalidateOf(router, route.path)
        const resolved = yield* Effect.exit(cache.cache)
        if (Exit.isFailure(resolved)) return 'store' as const
        const store = validateStore(resolved.value, stale)
        const versions = store.pageVersions
        if (locales && (typeof versions?.read !== 'function' || typeof versions.commit !== 'function'))
          throw new Error('prerenderLocales requires pageVersions.read and commit')
        let result: boolean | PreparationFailure | undefined
        const record = (value: boolean | PreparationFailure) => {
          result = value
        }
        const attempt = yield* Effect.exit(
          sharedPage(store, url, route, revalidate ?? false, stale, signedOutRender(router, url), record),
        )
        return result ?? (Exit.isFailure(attempt) ? 'store' : 'incomplete')
      })
    return runEffect(
      Effect.gen(function* () {
        const paths = yield* enumerate()
        const report: PrerenderOutcome[] = []
        for (const neutral of new Set(paths)) {
          for (const base of bases) {
            const path = base && neutral === '/' ? base : base + neutral
            const url: URL = new URL(path, origin)
            const route = pageRoute(url)
            if (!route || url.origin !== origin || (domains && localeRedirect(url, domains.legacy))) continue
            const result = yield* prepare(url, route)
            report.push(
              result === true
                ? { path, status: 'stored' }
                : { path, status: 'failed', reason: result === false ? 'invalidated' : result },
            )
          }
        }
        return report
      }),
    )
  }
  const prerender = async (origin?: string) =>
    (await prerenderReport(origin)).filter((item) => item.status === 'stored').map((item) => item.path)
  const fetch = async (request: globalThis.Request): Promise<Response> => {
    const url = new URL(request.url)
    const { pathname } = url
    const locale = domains?.byOrigin.get(url.origin)
    if (domains) {
      const host = request.headers.get('host')
      if (!locale || pathname.startsWith('//')) return new Response(null, { status: 400 })
      if (
        host !== null &&
        (!/^[^\s/@?#\\,]+$/.test(host) || host.endsWith(':') || URL.parse(`https://${host}`)?.origin !== url.origin)
      )
        return new Response(null, { status: 400 })
      if (request.method === 'GET' || request.method === 'HEAD') {
        const redirect = localeRedirect(url, domains.legacy)
        if (redirect) return redirect
      }
    }
    const cors = corsFor(options.cors ?? [], pathname)
    const csp =
      options.contentSecurityPolicy === false || process.env.NODE_ENV !== 'production'
        ? undefined
        : (options.contentSecurityPolicy ?? defaultContentSecurityPolicy)
    const secure = (response: Response) => secured(response, request, csp, cors)
    if (cors && isPreflight(request)) return secure(preflight(cors, request))
    // On a CORS path only an origin its options allow may write across sites; any other is refused like elsewhere.
    if (isCrossSiteWrite(request) && !(cors && corsAllows(cors, request)))
      return secure(new Response(null, { status: 403 }))
    const input = { url, headers: new Headers(request.headers) }
    const fields = headersFor(options.headers ?? [], input)
    const session = !!options.pageCache && signedIn(request, options.pageCache.sessions)
    let privatePage =
      url.searchParams.has('attempt') ||
      (pathname.startsWith(formPrefix) && returns.has(pathname.slice(formPrefix.length)))
    // A redirect or Middleware response can end routing before the Page guard runs.
    let privateResponse = session
    const answer = (response: Response) => {
      const final = applyRuleHeaders(secure(response), fields)
      if (privatePage || privateResponse) final.headers.set('cache-control', 'private, no-store')
      return final
    }
    const { app, calls } = await (loaded ??= load())
    // An RPC File's Form feedback is known only once the app is loaded.
    privatePage ||= pathname.startsWith(formPrefix) && returns.has(pathname.slice(formPrefix.length))
    const router = (options.router as Router | undefined) ?? app.router
    const services = requestServices(request, (inner) => fetch(inner))
    const middleware = options.middleware ?? app.middleware
    // A rewrite routes another path on this origin; the request keeps its method, headers and body.
    const rerouted = (req: globalThis.Request, to: string) => {
      const target = new URL(to, req.url)
      return target.origin === url.origin ? new Request(target, req) : undefined
    }
    const program = Effect.gen(function* () {
      const moved = firstMatch(options.redirects ?? [], input)
      if (moved)
        return new Response(null, { status: moved.rule.permanent ? 308 : 307, headers: { location: moved.to } })
      const rewritten = firstMatch(options.rewrites ?? [], input)
      const incoming = rewritten ? rerouted(request, rewritten.to) : request
      if (!incoming) return new Response(null, { status: 400 })
      const decided: MiddlewareResult = middleware
        ? yield* Effect.provideService(
            asEffect(() => middleware(incoming, based(new URL(incoming.url).pathname).base)),
            Locale,
            locale,
          )
        : undefined
      if (decided instanceof Response) return decided
      privateResponse = decided?.privateResponse === true
      const routed = decided?.rewrite ? rerouted(incoming, decided.rewrite) : incoming
      if (!routed) return new Response(null, { status: 400 })
      const answer = Effect.gen(function* () {
        const response = yield* calls(routed)
        if (response) return response
        const target = new URL(routed.url)
        const controller = matchController(app.controllers, target.pathname)
        if (controller) {
          const served = yield* serveController(
            controller,
            routed,
            services.status,
            options.bodyLimit ?? BODY_LIMIT,
          ).pipe(
            Effect.provideService(SiteOrigin, pageOrigin ?? target.origin),
            // A Controller that fails with NotFoundPage answers as a path with no page: the not-found page.
            Effect.catchIf(
              (e) => e instanceof NotFoundPage,
              () => Effect.succeed(undefined),
            ),
          )
          if (served) return served
        }
        privatePage ||=
          session ||
          target.searchParams.has('attempt') ||
          (!!options.pageCache && signedIn(routed, options.pageCache.sessions))
        if (request.method === 'GET' && target.href === url.href) yield* returns.take(url, services)
        const skip =
          privatePage ||
          (services.status() ?? 200) !== 200 ||
          services.hasCookieWrites() ||
          privateOutput(fields) ||
          privateOutput(new Headers(decided?.headers))
        const rendered = yield* skip && router ? render(router, routed) : page(router, routed)
        return target.pathname === url.pathname && target.search === url.search
          ? rendered
          : withPageRewrite(rendered, target, based(target.pathname).base)
      })
      return withHeaders(yield* answer, decided?.headers)
    }).pipe(Effect.catchIf((e) => !isControl(e), Effect.die))
    try {
      return answer(services.finish(await runEffect(observed(program, request, pathname), { request: services.layer })))
    } catch (e) {
      if (e instanceof Redirect)
        return answer(services.finish(new Response(null, { status: 302, headers: { location: e.to } })))
      if (e instanceof NotFound) return answer(services.finish(new Response(null, { status: 404 })))
      const shown = (request.headers.get('accept') ?? '').includes('text/html') ? devErrorPage(e) : undefined
      return answer(services.finish(shown ?? new Response(null, { status: 500 })))
    } finally {
      services.runAfter()
    }
  }
  return {
    fetch,
    prerender,
    prerenderReport,
    prepareExport,
    ...(domains && { localeDomains: domains.origins }),
    ...(options.publicValues && { publicTransfer: options.publicValues.transfer }),
  }
}
