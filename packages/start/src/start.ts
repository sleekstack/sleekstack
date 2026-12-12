import {
  HEAD_HEADER,
  handle,
  type Loaders,
  NotFound,
  Redirect,
  revalidateOf,
  type Router,
  type RouteTable,
  staticPaths,
  stripBase,
  withPageRewrite,
} from '@sleekstack/router'
import { configureRuntime, runEffect } from '@sleekstack/runtime'
import { Cause, Config, Effect, Exit, Layer, LogLevel, References } from 'effect'
import type { DiscoveredApp } from './app'
import { matchController, serveController } from './controller'
import { type Middleware, type MiddlewareResult, withHeaders } from './middleware'
import { type PageCacheOptions, sharedPage, signedIn, signedOut } from './pageCache'
import { firstMatch, type HeaderRule, headersFor, type PathRule, type RedirectRule } from './rules'
import { registry } from './serverFn'
import type { ServerServiceEntry } from './service'
import {
  type CorsOptions,
  corsFor,
  defaultContentSecurityPolicy,
  corsAllows,
  isCrossSiteWrite,
  isPreflight,
  preflight,
  secured,
} from './security'
import { requestServices } from './services'
import { BODY_LIMIT, endpoint, formEndpoint } from './wire'

/** What `start` takes: the page router and the Server Service registry (`virtual:sleek/server-registry`). */
export interface StartOptions<T extends RouteTable = RouteTable, RP = any> {
  /** The page router. Default: the discovered app's; with neither, every page answers 404. */
  readonly router?: Router<T, RP>
  /**
   * The Server Services (the generated registry), each method served at `POST /_sleek/fn/<Tag id>.<method>`. An entry
   * the discovered app also carries registers once.
   */
  readonly services?: ReadonlyArray<ServerServiceEntry>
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
}

/** The app `start` returns: a standard `fetch` handler. */
export interface Start {
  readonly fetch: (request: globalThis.Request) => Promise<Response>
  /**
   * Renders every page's `staticParams` paths signed out, at `origin`, into the page cache, replacing what it held:
   * the paths rendered. Without `pageCache`, none.
   */
  readonly prerender: (origin?: string) => Promise<ReadonlyArray<string>>
}

const isControl = (e: unknown): e is Redirect | NotFound => e instanceof Redirect || e instanceof NotFound

const MISSING_APP =
  'sleekstack: start() found no discovered app (virtual:sleek/server-app). Add serverServices() from @sleekstack/ui-vite to the Vite config.'

/**
 * The app the Vite plugin discovered, imported on the first request, never at module load: its Controllers may import
 * `start` themselves.
 */
export const discover = (): Promise<DiscoveredApp> =>
  import('./discovered').then(({ default: app }) => {
    if (app) return app
    throw new Error(MISSING_APP)
  })

const sink = (cause: Cause.Cause<unknown>) => console.error(Cause.pretty(cause))

/**
 * Where the dev server (`serverServices()` of `@sleekstack/ui-vite`) puts its error page maker: the HTML that shows an
 * error in the browser, with its file and line. Absent outside dev.
 */
const DEV_ERROR_PAGE = Symbol.for('@sleekstack/start/devErrorPage')

/** A 500 showing `error` in the browser, as a page the document wrapper wraps: in dev only, else undefined. */
const devErrorPage = (error: unknown, status = 500): Response | undefined => {
  const page = (globalThis as { [DEV_ERROR_PAGE]?: (error: unknown) => string })[DEV_ERROR_PAGE]?.(error)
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
  let loaded:
    | Promise<{ app: DiscoveredApp; calls: (request: globalThis.Request) => ReturnType<ReturnType<typeof endpoint>> }>
    | undefined
  const load = () =>
    discover().then((app) => {
      const generated = (app.services ?? []).map((s) => s.entry)
      const listed = options.services ?? []
      const functions = registry([...listed, ...generated.filter((e) => !listed.some((o) => o.tag === e.tag))])
      const limit = options.bodyLimit ?? BODY_LIMIT
      const call = endpoint(functions, limit)
      const form = formEndpoint(functions, limit)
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
    const base = (options.bases ?? []).find((b) => stripBase(b, pathname) !== undefined) ?? ''
    return { base, path: stripBase(base, pathname)! }
  }
  const render = (router: Router, request: globalThis.Request) =>
    Effect.flatMap(Effect.context<never>(), (runtime) =>
      Effect.promise(async () => {
        let failure: Cause.Cause<unknown> | undefined
        const onError = (cause: Cause.Cause<unknown>) => {
          sink(cause)
          failure ??= cause
        }
        const response = await handle(router, request, {
          runtime,
          onError,
          base: based(new URL(request.url).pathname).base,
        })
        // A render that failed with nothing to show shows its error in dev.
        return (response.status >= 500 && !response.body && failure && devErrorPage(Cause.squash(failure))) || response
      }),
    )
  // A shared page renders with a signed-out request's own services: the visitor's cookies never reach it.
  const signedOutRender = (router: Router, request: globalThis.Request) => {
    const own = requestServices(signedOut(request))
    return Effect.map(Effect.provide(render(router, signedOut(request)), own.layer), (response) => {
      own.runAfter()
      return own.finish(response)
    })
  }
  const page = (router: Router | undefined, request: globalThis.Request) => {
    const cache = options.pageCache
    if (!router) return Effect.succeed(new Response(null, { status: 404 }))
    if (!cache) return render(router, request)
    if (signedIn(request, cache.sessions))
      return Effect.map(render(router, request), (r) => withHeaders(r, { 'cache-control': 'private, no-store' }))
    if (request.method !== 'GET') return render(router, request)
    const { path } = based(new URL(request.url).pathname)
    return Effect.flatMap(revalidateOf(router, path), (revalidate) =>
      revalidate === undefined
        ? render(router, request)
        : Effect.flatMap(cache.cache, (store) =>
            sharedPage(store, request, revalidate, signedOutRender(router, request), false, path),
          ),
    )
  }
  const prerender = async (origin = 'http://localhost') => {
    const { app } = await (loaded ??= load())
    const router = (options.router as Router | undefined) ?? app.router
    const cache = options.pageCache
    if (!cache || !router) return []
    return runEffect(
      Effect.gen(function* () {
        const store = yield* cache.cache
        // A page's `staticParams` reads as a signed-out request at `origin`.
        const paths = yield* Effect.provide(staticPaths(router), requestServices(new Request(origin)).layer)
        for (const path of paths) {
          const request = new Request(new URL(path, origin))
          const revalidate = yield* revalidateOf(router, new URL(request.url).pathname)
          yield* sharedPage(store, request, revalidate ?? false, signedOutRender(router, request), true)
        }
        return paths
      }),
    )
  }
  const fetch = async (request: globalThis.Request): Promise<Response> => {
    const pathname = new URL(request.url).pathname
    const cors = corsFor(options.cors ?? [], pathname)
    const csp =
      options.contentSecurityPolicy === false || process.env.NODE_ENV !== 'production'
        ? undefined
        : (options.contentSecurityPolicy ?? defaultContentSecurityPolicy)
    const answer = (response: Response) => secured(response, request, csp, cors)
    if (cors && isPreflight(request)) return answer(preflight(cors, request))
    // On a CORS path only an origin its options allow may write across sites; any other is refused like elsewhere.
    if (isCrossSiteWrite(request) && !(cors && corsAllows(cors, request)))
      return answer(new Response(null, { status: 403 }))
    const { app, calls } = await (loaded ??= load())
    const router = (options.router as Router | undefined) ?? app.router
    const services = requestServices(request)
    const middleware = options.middleware ?? app.middleware
    const url = new URL(request.url)
    // A rewrite routes another path on this origin; the request keeps its method, headers and body.
    const rerouted = (req: globalThis.Request, to: string) => new Request(new URL(to, req.url), req)
    const program = Effect.gen(function* () {
      const moved = firstMatch(options.redirects ?? [], url)
      if (moved)
        return new Response(null, { status: moved.rule.permanent ? 308 : 307, headers: { location: moved.to } })
      const rewritten = firstMatch(options.rewrites ?? [], url)
      const incoming = rewritten ? rerouted(request, rewritten.to) : request
      const decided: MiddlewareResult = middleware ? yield* middleware(incoming) : undefined
      if (decided instanceof Response) return decided
      const routed = decided?.rewrite ? rerouted(incoming, decided.rewrite) : incoming
      const answer = Effect.gen(function* () {
        const response = yield* calls(routed)
        if (response) return response
        const target = new URL(routed.url)
        const controller = matchController(app.controllers, target.pathname)
        if (controller) return yield* serveController(controller, routed, services.status, options.bodyLimit ?? BODY_LIMIT)
        const rendered = yield* page(router, routed)
        return target.pathname === url.pathname && target.search === url.search
          ? rendered
          : withPageRewrite(rendered, target, based(target.pathname).base)
      })
      return withHeaders(yield* answer, decided?.headers)
    }).pipe(
      Effect.map((response) => withHeaders(response, headersFor(options.headers ?? [], url.pathname))),
      Effect.catchIf((e) => !isControl(e), Effect.die),
    )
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
  return { fetch, prerender }
}
