import { type Node, renderToStream, renderToString, type StreamOptions } from '@sleekstack/ui'
import { Cause, Context, Effect, Exit, Layer, Option } from 'effect'
import { Base, Locale, SiteOrigin, stripBase, withBase } from './base.js'
import { fill, match, routeLayer, type RouteTable } from './index.js'
import { keyOf, Loaders, ServerLoaders, withLoaders } from './loader.js'
import { controlOf, isControl, loadPage, NotFound, PageShown, Redirect, resolve, type Router, view } from './resolve.js'

/** How `handle` runs a page. */
export interface HandleOptions {
  /** Resolve Deferred loaders before rendering an inert document. */
  readonly settle?: boolean
  /** Check only after consuming the complete body, including deferred boundaries. */
  readonly onCompletion?: (check: (body: string) => boolean, streamed: boolean) => void
  readonly onOutcome?: StreamOptions['onOutcome']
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
  readonly locale?: string
  /** The site's public origin, read as `SiteOrigin`. Default the request's. */
  readonly origin?: string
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
  const all = new ServerLoaders()
  let required: string[] = []
  let notify = opts.onOutcome
  const finish: NonNullable<HandleOptions['onOutcome']> = (state) => {
    const observer = notify
    notify = undefined
    observer?.(state === 'complete' && !all.ready(required) ? 'failed' : state)
  }
  const redirectTo = (to: string) => {
    finish('redirect')
    return new Response(null, { status: 302, headers: { location: withBase(base, to) } })
  }
  const href = (stripBase(base, url.pathname) ?? url.pathname) + url.search
  const runtime = opts.runtime ?? Context.empty()
  const based = Layer.mergeAll(
    Layer.succeed(Base, base),
    Layer.succeed(Locale, opts.locale),
    Layer.succeed(SiteOrigin, opts.origin ?? url.origin),
  )
  const signal = opts.onCompletion || opts.onOutcome ? request.signal : undefined
  const exit = await Effect.runPromiseExitWith(runtime)(
    Effect.provide(resolve(r, href, url.origin, !opts.settle), Layer.merge(Layer.succeed(Loaders, all), based)),
    { signal },
  )
  const fail = (cause: Cause.Cause<unknown>) => {
    finish(Cause.hasInterruptsOnly(cause) ? 'interrupted' : 'failed')
    opts.onError?.(cause)
    return new Response(null, { status: 500 })
  }
  if (Exit.isFailure(exit)) return fail(exit.cause)
  const res = exit.value
  if (res.href !== href) return redirectTo(res.href)
  const loaders = Layer.merge(withLoaders(all), based)
  const missingLayer = () => Layer.merge(withLoaders(new ServerLoaders()), based)
  const notFoundPage = (): Promise<Response> => {
    finish('missing')
    return render(r.notFound(), missingLayer(), 404, false, true)
  }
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
    let reported = false
    const onError = (cause: Cause.Cause<unknown>) => {
      all.failed = true
      const c = controlOf(cause)
      if (c) ctl ??= c
      else if (!Cause.hasInterruptsOnly(cause)) {
        reported = true
        opts.onError?.(cause)
      }
    }
    let html: string | ReadableStream<string> = ''
    let head = ''
    let sent = false
    const onHead = (h: string) => {
      head = h
      sent = true
    }
    try {
      // A streamed boundary's redirect, once the shell is sent, is the browser's to follow.
      const navigateOn = (cause: Cause.Cause<unknown>) => {
        all.failed = true
        const c = controlOf(cause)
        return c instanceof Redirect ? withBase(base, c.to) : undefined
      }
      // The UI renderer starts its own fiber. Stop it too when a refresh loses its lease.
      if (signal)
        page = Effect.raceFirst(
          page,
          Effect.callback<never>((resume) => {
            const stop = () => resume(Effect.interrupt)
            if (signal.aborted) return stop()
            signal.addEventListener('abort', stop, { once: true })
            return Effect.sync(() => signal.removeEventListener('abort', stop))
          }),
        )
      html = stream
        ? await renderToStream(page, {
            layer,
            onError,
            runtime,
            navigateOn,
            onHead,
            onOutcome: (state) => {
              // Before the shell, control returns here as a typed redirect or missing page.
              if (sent) finish(status === 200 ? state : 'failed')
            },
            shellControl: (cause) => !!controlOf(cause),
            missingOn: (cause) =>
              controlOf(cause) instanceof NotFound ? Effect.provide(r.notFound(), missingLayer()) : undefined,
          })
        : await renderToString(page, { layer, onError, runtime, onHead })
    } catch (error) {
      const e = error
      if (!isControl(e)) {
        finish(signal?.aborted ? 'interrupted' : 'failed')
        return reported ? new Response(null, { status: 500 }) : fail(Cause.die(error))
      }
      ctl ??= e
    }
    if (ctl instanceof Redirect) return redirectTo(ctl.to)
    if (ctl && status !== 404) return notFoundPage()
    // A loader's server error an `error` file rendered is still reported.
    if (status >= 500 && 'error' in res) opts.onError?.(Cause.fail(res.error))
    if (!stream) finish(status === 200 ? 'complete' : 'failed')
    const body =
      typeof html === 'string'
        ? `${notFound ? '<template data-sleek-not-found></template>' : ''}${html}`
        : html.pipeThrough(new TextEncoderStream(), { signal })
    // Every page carries the header, empty when it has no head tags: it marks a page for the document wrapper.
    return new Response(body, { status, headers: { ...HTML, [HEAD_HEADER]: encodeURIComponent(head) } })
  }
  if (res._tag !== 'Page') return notFoundPage()
  const status = 'error' in res ? statusOf(res.error) : 200
  const stream = !opts.settle && (res.code.deferred?.length ?? 0) > 0
  if (opts.onCompletion || opts.onOutcome)
    required = (res.code.loaders ?? []).map((loader) => keyOf(loader, res.match.pathname))
  opts.onCompletion?.((body) => status === 200 && all.complete(body, required), stream)
  const layer = Layer.merge(loaders, routeLayer(res.match))
  const purpose = `${request.headers.get('purpose')} ${request.headers.get('sec-purpose')}`
  if (opts.settle || stream || status !== 200 || request.method !== 'GET' || /prefetch|prerender/i.test(purpose))
    return render(view(res.code), layer, status, stream)

  const scope = new PageShown()
  try {
    const response = await render(Effect.provideService(view(res.code), PageShown.current, scope), layer, status)
    if (response.status === 200 && !all.failed && !request.signal.aborted) await Effect.runPromise(scope.release())
    return response
  } finally {
    scope.discard()
  }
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

/** Concrete staticParams paths for the selected Page, or every Page when prerendering. */
export const staticPaths = <R>(
  router: Router<any, R>,
  selected?: string,
): Effect.Effect<ReadonlyArray<string>, unknown, R> =>
  Effect.map(
    Effect.forEach(
      Object.entries<string>(router.table).filter(([name]) => selected === undefined || name === selected),
      ([name, pattern]) =>
        Effect.flatMap(loadPage(router.pages[name]!), (code) =>
          code.staticParams
            ? Effect.map(code.staticParams, (all) => all.map((params) => fill(pattern, params)))
            : Effect.succeed([]),
        ),
    ),
    (paths) => paths.flat(),
  )
