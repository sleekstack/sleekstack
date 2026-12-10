import { type Node, renderToString } from '@sleekstack/ui'
import { Cause, Effect, Exit, Layer, Runtime } from 'effect'
import { routeLayer, type RouteTable } from './index'
import { type Held, Loaders, withLoaders } from './loader'
import { controlOf, isControl, type NotFound, Redirect, resolve, type Router, view } from './resolve'

/** How `handle` runs a page. */
export interface HandleOptions {
  /** Gets a 500's cause: a redirect loop, a defect, or a render failure. */
  readonly onError?: (cause: Cause.Cause<unknown>) => void
  /**
   * Runs the loaders and the render on this runtime, so they see its FiberRefs and services (`start` passes the
   * request fiber's `Effect.runtime()`). Default: Effect's own.
   */
  readonly runtime?: Runtime.Runtime<never>
}

const redirectTo = (location: string) => new Response(null, { status: 302, headers: { location } })

const HTML = { 'content-type': 'text/html; charset=utf-8' }

// A loader error with a numeric `status` (an HTTP error, say) sets the response status; any other is a 500.
const statusOf = (e: unknown): number => {
  const s = (e as { status?: unknown } | null)?.status
  return typeof s === 'number' && s >= 400 && s < 600 ? s : 500
}

/**
 * Turns a request into a response. It runs the page's declared loaders first, so a redirect is a 302 to where the
 * redirects end, a not-found is a 404 with the router's not-found page, and a loader failure renders the page with the
 * error's status. Loader results ride the hydration payload.
 */
export const handle = async <T extends RouteTable>(
  router: Router<T, any>,
  request: Request,
  opts: HandleOptions = {},
): Promise<Response> => {
  const r: Router = router
  const url = new URL(request.url)
  const href = url.pathname + url.search
  const all = new Map<string, Held>()
  const runtime = opts.runtime ?? Runtime.defaultRuntime
  const exit = await Runtime.runPromiseExit(runtime)(
    Effect.provide(resolve(r, href, url.origin), Layer.succeed(Loaders, all)),
  )
  const fail = (cause: Cause.Cause<unknown>) => (opts.onError?.(cause), new Response(null, { status: 500 }))
  if (Exit.isFailure(exit)) return fail(exit.cause)
  const res = exit.value
  if (res.href !== href) return redirectTo(res.href)
  const loaders = withLoaders(all)
  const notFoundPage = (): Promise<Response> => render(r.notFound(), loaders, 404)
  const render = async (
    page: Effect.Effect<Node, any, any>,
    layer: Layer.Layer<any, any>,
    status: number,
  ): Promise<Response> => {
    // A loader the page reads without declaring it on its route can still redirect or not-find: the string render
    // answers it like a declared one.
    let ctl: Redirect | NotFound | undefined
    const onError = (cause: Cause.Cause<unknown>) => {
      const c = controlOf(cause)
      if (c) ctl ??= c
      else opts.onError?.(cause)
    }
    let html = ''
    try {
      html = await renderToString(page, { layer, onError, runtime })
    } catch (error) {
      const e = Runtime.isFiberFailure(error) ? Cause.squash(error[Runtime.FiberFailureCauseId]) : error
      if (!isControl(e)) return fail(Cause.die(error))
      ctl ??= e
    }
    if (ctl instanceof Redirect) return redirectTo(ctl.to)
    if (ctl && status !== 404) return notFoundPage()
    return new Response(html, { status, headers: HTML })
  }
  if (res._tag !== 'Page') return notFoundPage()
  const status = 'error' in res ? statusOf(res.error) : 200
  return render(view(res.code), Layer.merge(loaders, routeLayer(res.match)), status)
}
