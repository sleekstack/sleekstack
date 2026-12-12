import { type Node, renderToStream, renderToString } from '@sleekstack/ui'
import { Cause, Context, Effect, Exit, Layer, Option } from 'effect'
import { Base, stripBase, withBase } from './base'
import { fill, match, routeLayer, type RouteTable } from './index'
import { type Held, Loaders, withLoaders } from './loader'
import { controlOf, isControl, loadPage, type NotFound, Redirect, resolve, type Router, view } from './resolve'

/** How `handle` runs a page. */
export interface HandleOptions {
  /** Gets a 500's cause: a redirect loop, a defect, or a render failure. */
  readonly onError?: (cause: Cause.Cause<unknown>) => void
  /**
   * Runs the loaders and the render on this runtime, so they see its FiberRefs and services (`start` passes the
   * request fiber's `Effect.context()`). Default: Effect's own.
   */
  readonly runtime?: Context.Context<never>
  /**
   * The path the request's page sits under (`/de`): matched without it, its redirects put back under it, and read as
   * `Base` by the render. Default `''`.
   */
  readonly base?: string
}

const HTML = { 'content-type': 'text/html; charset=utf-8' }
/**
 * The response header carrying the page's `Head` markup (percent-encoded) for whatever wraps the page in its document;
 * the wrapper puts it in the document head and drops the header. Every page answer carries it (empty without head
 * tags), so it also tells a page from a Controller's own HTML.
 */
export const HEAD_HEADER = 'x-sleek-head'

/** Adds the server rewrite target to a page response without buffering its body. */
export const withPageRewrite = (response: Response, target: URL, base: string): Response => {
  if (!response.body || !response.headers.has(HEAD_HEADER)) return response
  const href = (stripBase(base, target.pathname) ?? target.pathname) + target.search
  const marker = `<template data-sleek-rewrite="${encodeURIComponent(href)}" data-sleek-base="${encodeURIComponent(base)}"></template>`
  const body = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      start: (out) => out.enqueue(new TextEncoder().encode(marker)),
    }),
  )
  const headers = new Headers(response.headers)
  headers.delete('content-length')
  return new Response(body, { status: response.status, statusText: response.statusText, headers })
}

// A loader error with a numeric `status` (an HTTP error, say) sets the response status; any other is a 500.
const statusOf = (e: unknown): number => {
  const s = (e as { status?: unknown } | null)?.status
  return typeof s === 'number' && s >= 400 && s < 600 ? s : 500
}

/**
 * Turns a request into a response. It runs the page's declared loaders first, so a redirect is a 302 to where the
 * redirects end, a not-found is a 404 with the router's not-found page, and a loader failure renders the page with the
 * error's status. Loader results ride the hydration payload. A page with `deferred` loaders is streamed: its shell is
 * sent without waiting for them, and each `<Pending stream>` boundary follows as they resolve.
 */
export const handle = async <T extends RouteTable>(
  router: Router<T, any>,
  request: Request,
  opts: HandleOptions = {},
): Promise<Response> => {
  const r: Router = router
  const url = new URL(request.url)
  const base = opts.base ?? ''
  const redirectTo = (to: string) => new Response(null, { status: 302, headers: { location: withBase(base, to) } })
  const href = (stripBase(base, url.pathname) ?? url.pathname) + url.search
  const all = new Map<string, Held>()
  const runtime = opts.runtime ?? Context.empty()
  const based = Layer.succeed(Base, base)
  const exit = await Effect.runPromiseExitWith(runtime)(
    Effect.provide(resolve(r, href, url.origin, true), Layer.merge(Layer.succeed(Loaders, all), based)),
  )
  const fail = (cause: Cause.Cause<unknown>) => (opts.onError?.(cause), new Response(null, { status: 500 }))
  if (Exit.isFailure(exit)) return fail(exit.cause)
  const res = exit.value
  if (res.href !== href) return redirectTo(res.href)
  const loaders = Layer.merge(withLoaders(all), based)
  const notFoundPage = (): Promise<Response> => render(r.notFound(), loaders, 404, false, true)
  const render = async (
    page: Effect.Effect<Node, any, any>,
    layer: Layer.Layer<any, any>,
    status: number,
    stream = false,
    notFound = false,
  ): Promise<Response> => {
    // A loader the page reads without declaring it on its route can still redirect or not-find: the string render
    // answers it like a declared one.
    let ctl: Redirect | NotFound | undefined
    const onError = (cause: Cause.Cause<unknown>) => {
      const c = controlOf(cause)
      if (c) ctl ??= c
      else opts.onError?.(cause)
    }
    let html: string | ReadableStream<string> = ''
    let head = ''
    const onHead = (h: string) => void (head = h)
    try {
      // A streamed boundary's redirect, once the shell is sent, is the browser's to follow.
      const navigateOn = (cause: Cause.Cause<unknown>) => {
        const c = controlOf(cause)
        return c instanceof Redirect ? withBase(base, c.to) : undefined
      }
      html = stream
        ? await renderToStream(page, { layer, onError, runtime, navigateOn, onHead })
        : await renderToString(page, { layer, onError, runtime, onHead })
    } catch (error) {
      const e = error
      if (!isControl(e)) return fail(Cause.die(error))
      ctl ??= e
    }
    if (ctl instanceof Redirect) return redirectTo(ctl.to)
    if (ctl && status !== 404) return notFoundPage()
    // A loader's server error an `error` file rendered is still reported.
    if (status >= 500 && 'error' in res) opts.onError?.(Cause.fail(res.error))
    const body =
      typeof html === 'string'
        ? `${notFound ? '<template data-sleek-not-found></template>' : ''}${html}`
        : html.pipeThrough(new TextEncoderStream())
    // Every page carries the header, empty when it has no head tags: it marks a page for the document wrapper.
    return new Response(body, { status, headers: { ...HTML, [HEAD_HEADER]: encodeURIComponent(head) } })
  }
  if (res._tag !== 'Page') return notFoundPage()
  const status = 'error' in res ? statusOf(res.error) : 200
  const stream = (res.code.deferred?.length ?? 0) > 0
  return render(view(res.code), Layer.merge(loaders, routeLayer(res.match)), status, stream)
}

/**
 * How long the page at `pathname` may be shared between signed-out visitors: its `revalidate` in seconds, `false`
 * (until revalidated), or `undefined` (never shared, and for a path no page matches).
 */
export const revalidateOf = (router: Router<any, any>, pathname: string): Effect.Effect<number | false | undefined> =>
  Option.match(match(router.table, pathname), {
    onNone: () => Effect.succeed(undefined),
    onSome: (m) =>
      Effect.map(loadPage(router.pages[m.name]!), (code) => code.revalidate ?? (code.staticParams ? false : undefined)),
  })

/** The paths of every page with `staticParams`, each filled with its params: what a prerender renders. */
export const staticPaths = <R>(router: Router<any, R>): Effect.Effect<ReadonlyArray<string>, unknown, R> =>
  Effect.map(
    Effect.forEach(Object.entries<string>(router.table), ([name, pattern]) =>
      Effect.flatMap(loadPage(router.pages[name]!), (code) =>
        code.staticParams
          ? Effect.map(code.staticParams, (all) => all.map((params) => fill(pattern, params)))
          : Effect.succeed([]),
      ),
    ),
    (paths) => paths.flat(),
  )
