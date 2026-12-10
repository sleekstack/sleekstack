import { handle, type Loaders, NotFound, Redirect, type Router, type RouteTable } from '@sleekstack/router'
import { configureRuntime, runEffect } from '@sleekstack/runtime'
import { Cause, Effect, Layer } from 'effect'
import type { DiscoveredApp } from './app'
import { matchController, serveController } from './controller'
import { registry } from './serverFn'
import type { ServerServiceEntry } from './service'
import { requestServices } from './services'
import { endpoint } from './wire'

/** What `start` takes: the page router and the Server Service registry (`virtual:sleek/server-registry`). */
export interface StartOptions<T extends RouteTable = RouteTable, RP = any> {
  /** The page router. Default: the discovered app's; with neither, every page answers 404. */
  readonly router?: Router<T, RP>
  /**
   * The Server Services (the generated registry), each method served at `POST /_sleek/fn/<Tag id>.<method>`. An entry
   * the discovered app also carries registers once.
   */
  readonly services?: ReadonlyArray<ServerServiceEntry>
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
const discover = (): Promise<DiscoveredApp> =>
  import('./discovered').then(({ default: app }) => {
    if (app) return app
    throw new Error(MISSING_APP)
  })

const sink = (cause: Cause.Cause<unknown>) => console.error(Cause.pretty(cause))

/**
 * The server entry. It configures the runtime over the discovered Layer Files and generated Server Services on the
 * first request, and `fetch` answers each request in one Request Scope: a Server Service call, else the first
 * Controller matching the path, else the router's page (an unmatched path is its not-found page with 404). A defect
 * or unhandled failure is logged and answers an empty 500.
 *
 * The discovered app is `virtual:sleek/server-app`, served by `serverServices()` from `@sleekstack/ui-vite`.
 */
export const start = <const T extends RouteTable, RP = never>(options: StartOptions<T, RP> = {}): Start => {
  let loaded: Promise<{ app: DiscoveredApp; calls: ReturnType<typeof endpoint> }> | undefined
  const load = () =>
    discover().then((app) => {
      const generated = (app.services ?? []).map((s) => s.entry)
      const listed = options.services ?? []
      const calls = endpoint(registry([...listed, ...generated.filter((e) => !listed.some((o) => o.tag === e.tag))]))
      configureRuntime({
        // Requirements are untyped here: the generated code checks them.
        layer: Layer.provideMerge(
          Layer.mergeAll(Layer.empty, ...(app.services ?? []).map((s) => s.layer)),
          app.layer ?? Layer.empty,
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
    const { app, calls } = await (loaded ??= load())
    const router = (options.router as Router | undefined) ?? app.router
    const services = requestServices(request)
    const pathname = new URL(request.url).pathname
    const program = Effect.gen(function* () {
      const response = yield* calls(request)
      if (response) return response
      const controller = matchController(app.controllers, pathname)
      return yield* controller ? serveController(controller, request, services.status) : page(router, request)
    }).pipe(Effect.catchIf((e) => !isControl(e), Effect.die))
    try {
      return services.finish(await runEffect(program, { request: services.layer }))
    } catch (e) {
      if (e instanceof Redirect)
        return services.finish(new Response(null, { status: 302, headers: { location: e.to } }))
      if (e instanceof NotFound) return services.finish(new Response(null, { status: 404 }))
      return services.finish(new Response(null, { status: 500 }))
    }
  }
  return { fetch }
}
