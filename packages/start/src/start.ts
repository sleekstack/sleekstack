import { handle, type Loaders, NotFound, Redirect, type Router, type RouteTable } from '@sleekstack/router'
import { configureRuntime, runEffect } from '@sleekstack/runtime'
import { Cause, Config, Effect, Exit, Layer, Logger, LogLevel } from 'effect'
import type { DiscoveredApp } from './app'
import { matchController, serveController } from './controller'
import { registry } from './serverFn'
import type { ServerServiceEntry } from './service'
import {
  type CorsOptions,
  corsFor,
  defaultContentSecurityPolicy,
  isCrossSiteWrite,
  isPreflight,
  preflight,
  secured,
} from './security'
import { requestServices } from './services'
import { BODY_LIMIT, endpoint } from './wire'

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
}

/** The app `start` returns: a standard `fetch` handler. */
export interface Start {
  readonly fetch: (request: globalThis.Request) => Promise<Response>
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

/** The minimum log level: `LOG_LEVEL` (`all`, `trace`, `debug`, `info`, `warn`, `error`, `fatal`, `off`), default `info`. */
const logLevel = Layer.unwrapEffect(
  Effect.map(Effect.orDie(Config.withDefault(Config.logLevel('LOG_LEVEL'), LogLevel.Info)), Logger.minimumLogLevel),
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
  let loaded: Promise<{ app: DiscoveredApp; calls: ReturnType<typeof endpoint> }> | undefined
  const load = () =>
    discover().then((app) => {
      const generated = (app.services ?? []).map((s) => s.entry)
      const listed = options.services ?? []
      const calls = endpoint(
        registry([...listed, ...generated.filter((e) => !listed.some((o) => o.tag === e.tag))]),
        options.bodyLimit ?? BODY_LIMIT,
      )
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
  const page = (router: Router | undefined, request: globalThis.Request) =>
    router
      ? Effect.flatMap(Effect.runtime<never>(), (runtime) =>
          Effect.promise(() => handle(router, request, { runtime, onError: sink })),
        )
      : Effect.succeed(new Response(null, { status: 404 }))
  const fetch = async (request: globalThis.Request): Promise<Response> => {
    const pathname = new URL(request.url).pathname
    const cors = corsFor(options.cors ?? [], pathname)
    const csp =
      options.contentSecurityPolicy === false || process.env.NODE_ENV !== 'production'
        ? undefined
        : (options.contentSecurityPolicy ?? defaultContentSecurityPolicy)
    const answer = (response: Response) => secured(response, request, csp, cors)
    if (cors && isPreflight(request)) return answer(preflight(cors, request))
    if (!cors && isCrossSiteWrite(request)) return answer(new Response(null, { status: 403 }))
    const { app, calls } = await (loaded ??= load())
    const router = (options.router as Router | undefined) ?? app.router
    const services = requestServices(request)
    const program = Effect.gen(function* () {
      const response = yield* calls(request)
      if (response) return response
      const controller = matchController(app.controllers, pathname)
      return yield* controller
        ? serveController(controller, request, services.status, options.bodyLimit ?? BODY_LIMIT)
        : page(router, request)
    }).pipe(Effect.catchIf((e) => !isControl(e), Effect.die))
    try {
      return answer(services.finish(await runEffect(observed(program, request, pathname), { request: services.layer })))
    } catch (e) {
      if (e instanceof Redirect)
        return answer(services.finish(new Response(null, { status: 302, headers: { location: e.to } })))
      if (e instanceof NotFound) return answer(services.finish(new Response(null, { status: 404 })))
      return answer(services.finish(new Response(null, { status: 500 })))
    }
  }
  return { fetch }
}
