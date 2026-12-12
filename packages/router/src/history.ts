import { hydrateMount, type Mounted, mount, type Node, type Store } from '@sleekstack/ui'
import { Cause, Effect, Exit, Fiber, Layer, Option } from 'effect'
import { type Match, match, routeLayer, type RouteTable } from './index'
import { type Held, isFor, Loaders, Navigating, withLoaders } from './loader'
import { Retry } from './boundary'
import {
  type AppLayer,
  controlOf,
  loadPage,
  NotFound,
  type PageCode,
  Redirect,
  resolve,
  type Router,
  view,
} from './resolve'
import { Base, stripBase, withBase } from './base'
import { Slots } from './slots'

/** `layer` is the app services for loaders and pages: required when the router's pages need any (`AppLayer`). */
export type StartOptions<R = never> = AppLayer<R> & {
  /** The element the pages render into. Server-rendered content in it is hydrated. */
  readonly container: Element
  /**
   * Gets failures the router does not handle itself (a `RedirectLoop`, a page's unhandled error). Default: the
   * browser's `reportError`, which logs it and fires the window's `error` event (the dev server's overlay shows it).
   */
  readonly onError?: (cause: Cause.Cause<unknown>) => void
  /**
   * The Store every page mounts into, so records and kept-alive atoms outlive a navigation; hydration seeds it
   * from the server state. The app owns it: the router never disposes it, not even in `dispose()`. Without it each page
   * gets a new Store, disposed when the page goes.
   */
  readonly store?: Store['Service']
  /**
   * The path the app's pages sit under (`/de`), `''` for none: routes match without it, the address bar shows it, and
   * the pages read it as `Base`. A link outside it, or with `hreflang`, loads its document.
   */
  readonly base?: string
}

/** A started router: `navigate` pushes `href` once its loaders settle; the latest navigation wins. */
export interface Navigation {
  navigate(href: string): Promise<void>
  dispose(): Promise<void>
}

type Mode = 'push' | 'replace' | 'pop'

/**
 * Runs `r` in the browser (R11): hydrates or mounts the current page, then handles same-origin link clicks,
 * back / forward and scroll restoration. A navigation runs the next page's loaders fresh before it shows, while the page
 * being left keeps reading the results it holds; once the next page shows, the results it does not use are dropped. A
 * newer navigation interrupts it, stopping its loads. A loader's or action's `redirect` navigates and its `notFound`
 * shows the router's not-found page.
 */
export const startRouter = async <T extends RouteTable, R>(
  router: Router<T, R>,
  opts: StartOptions<R>,
): Promise<Navigation> => {
  // The layer check is the signature's; inside, pages run under the merged layers.
  const r: Router = router
  const { container, store } = opts
  const hydrate = container.hasChildNodes()
  const marker = container.querySelector<HTMLTemplateElement>(':scope > template[data-sleek-rewrite]')
  const notFound = container.querySelector(':scope > template[data-sleek-not-found]')
  let rewritten = marker ? decodeURIComponent(marker.dataset.sleekRewrite!) : undefined
  const prefix = marker ? decodeURIComponent(marker.dataset.sleekBase!) : (opts.base ?? '')
  marker?.remove()
  notFound?.remove()
  const base = Layer.merge(opts.layer ?? Layer.empty, Layer.succeed(Base, prefix))
  const all = new Map<string, Held>()
  // An error file's retry shows the current page again, its loaders run fresh.
  const retry = Layer.succeed(
    Retry,
    Effect.promise(() => go(rewritten ?? shown, 'replace', rewritten !== undefined)),
  )
  const loaders = Layer.merge(withLoaders(all).pipe(Layer.provideMerge(base)), retry)
  const scrolls = new Map<string, number>()
  const newKey = () => Math.random().toString(36).slice(2)
  let key: string = history.state?.key ?? newKey()
  history.replaceState({ ...history.state, key, sleekRewrite: rewritten }, '')
  history.scrollRestoration = 'manual'
  // The app path of a URL on this origin (without the base), or `undefined` for one outside the base.
  const local = (pathname: string) => stripBase(prefix, pathname)
  const here = (u: URL | Location) => (local(u.pathname) ?? u.pathname) + u.search
  // The visible pathname and search, separate from the route that a rewrite shows.
  let shown = here(location)
  let nav: Fiber.Fiber<void, unknown> | undefined
  // The latest navigation's record, which its loaders and the page it shows read through `Navigating`.
  let current: Navigating['Service'] | undefined
  let mounted: Mounted | undefined
  // The routed page shown (not an intercepted one in a slot): what an intercepting route keeps on screen.
  let page: { readonly code: PageCode; readonly match: Match } | undefined
  // The intercepting route `href` takes from the page shown: a one-route router of its own, and the slot it fills.
  const interceptOf = (href: string): { readonly router: Router; readonly slot: string } | undefined => {
    if (!page) return undefined
    const { pathname } = new URL(href, location.href)
    const name = page.match.name
    const i = (r.intercepts ?? []).find(
      (x) =>
        (x.under === '/' || name === x.under || name.startsWith(`${x.under}/`)) &&
        Option.isSome(match({ [x.path]: x.path }, pathname)),
    )
    return (
      i && { router: { table: { [i.path]: i.path }, pages: { [i.path]: i.page }, notFound: r.notFound }, slot: i.slot }
    )
  }

  const report = opts.onError ?? ((cause: Cause.Cause<unknown>) => globalThis.reportError?.(Cause.squash(cause)))
  const onError = (cause: Cause.Cause<unknown>) => {
    const c = controlOf(cause)
    if (c instanceof Redirect) void go(c.to, 'push')
    else if (c instanceof NotFound) void show(r.notFound())
    else report(cause)
  }
  const show = async (app: Effect.Effect<Node, any, any>, route?: Layer.Layer<any>, navigating = {}) => {
    const layer = Layer.merge(loaders, Layer.succeed(Navigating, navigating))
    mounted = await mount(app, { container, layer: route ? Layer.merge(layer, route) : layer, onError, store })
  }

  const go = (href: string, mode: Mode, keepAddress = false): Promise<void> => {
    scrolls.set(key, scrollY)
    if (mode === 'pop') key = history.state?.key ?? newKey()
    if (nav) Effect.runFork(Fiber.interrupt(nav))
    // Each navigation loads again (R11): its loaders read the settled results as stale and replace them once loaded,
    // while the page being left keeps reading them. Loads in flight and unread prefetches are not stale.
    const settled = (h: Held) => !h.load && h.expires === undefined
    const stale = new Set([...all.values()].filter(settled))
    if (current) delete current.stale
    const rec: Navigating['Service'] = (current = { stale })
    const intercept = keepAddress ? undefined : interceptOf(href)
    const under = page
    const run = Effect.gen(function* () {
      const exit = yield* Effect.exit(
        Effect.provide(
          resolve(intercept?.router ?? r, href, location.origin),
          Layer.mergeAll(Layer.succeed(Loaders, all), Layer.succeed(Navigating, rec), base),
        ),
      )
      // A `RedirectLoop` or defect; a loader's error fails the page render.
      if (Exit.isFailure(exit)) return report(exit.cause)
      const res = exit.value
      if (res._tag === 'External') return location.assign(res.href)
      const shownHref = withBase(prefix, res.href)
      rewritten = keepAddress && res.href === href ? href : undefined
      if (mode === 'push') history.pushState({ key: (key = newKey()) }, '', shownHref)
      else if (rewritten === undefined && (mode === 'replace' || res.href !== href))
        history.replaceState({ key }, '', shownHref)
      const { pathname } = new URL(res.href, location.href)
      // Intercepted: the page shown stays, with the intercepting page (under its own route) in the slot.
      const slotted =
        intercept && under && res._tag === 'Page'
          ? Effect.provideService(view(under.code), Slots, {
              [intercept.slot]: Effect.provide(view(res.code), routeLayer(res.match)),
            })
          : undefined
      const [app, route] = slotted
        ? [slotted, routeLayer(under!.match)]
        : res._tag === 'NotFound'
          ? [r.notFound(), undefined]
          : [view(res.code), routeLayer(res.match)]
      if (!slotted) page = res._tag === 'Page' ? { code: res.code, match: res.match } : undefined
      const kept = slotted ? under!.match.pathname : pathname
      shown = here(location)
      yield* Effect.promise(() => show(app, route, rec))
      // Shown, unless a newer navigation has started and owns the map: drop the stale results nothing replaced and those
      // of other pathnames (redirect hops, the page left); results still loading fresh are read as they are from now.
      if (current === rec) {
        delete rec.stale
        for (const [k, h] of all)
          if (stale.has(h) || (settled(h) && !isFor(k, pathname) && !isFor(k, kept))) all.delete(k)
          else delete h.prior
      }
      scrollTo(0, mode === 'pop' ? (scrolls.get(key) ?? 0) : 0)
    })
    const fiber = (nav = Effect.runFork(run))
    return Effect.runPromise(Effect.asVoid(Fiber.await(fiber)))
  }

  const onClick = (event: Event) => {
    const ev = event as MouseEvent
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return
    const a = (ev.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
    const url = new URL(a.href, location.href)
    // A fragment of the page shown is the browser's to scroll to.
    // Outside the base, or another language's version of the page (`hreflang`), the browser loads the document.
    const path = local(url.pathname)
    if (url.origin !== location.origin || path === undefined || a.hasAttribute('hreflang')) return
    if (url.hash && here(url) === shown) return
    ev.preventDefault()
    void go(path + url.search + url.hash, 'push')
  }
  const onPop = () => {
    const address = here(location)
    // Native fragment entries have no state of their own. Keep the rewrite when the document URL did not change.
    if (address === shown && rewritten !== undefined && !history.state?.key) {
      history.replaceState({ ...history.state, key, sleekRewrite: rewritten }, '')
      return
    }
    const state = history.state?.sleekRewrite
    const target = typeof state === 'string' ? state : undefined
    if (address !== shown || target !== rewritten)
      void go(target ?? address + location.hash, 'pop', target !== undefined)
  }
  // Server markup is hydrated once its page's code is loaded, so the first render matches it. The router listens only
  // after that load: until then a link click is the browser's to follow, as before any script ran.
  const target = rewritten === undefined ? undefined : new URL(rewritten, location.origin)
  const first = notFound
    ? Option.none()
    : match(r.table, target?.pathname ?? local(location.pathname) ?? location.pathname, target?.search ?? location.search)
  const firstCode =
    hydrate && Option.isSome(first) ? await Effect.runPromise(loadPage(r.pages[first.value.name]!)) : undefined
  if (firstCode && Option.isSome(first)) page = { code: firstCode, match: first.value }
  const app = !hydrate ? undefined : firstCode ? view(firstCode) : r.notFound()
  container.addEventListener('click', onClick)
  addEventListener('popstate', onPop)

  if (app) {
    // The server already settled the loaders and sent their results: adopt its DOM without running them again.
    const layer = Option.isSome(first) ? Layer.merge(loaders, routeLayer(first.value)) : loaders
    mounted = await hydrateMount(app, { container, layer, onError, store })
  } else await go(here(location) + location.hash, 'replace')

  return {
    navigate: (href) => go(href, 'push'),
    dispose: async () => {
      container.removeEventListener('click', onClick)
      removeEventListener('popstate', onPop)
      if (nav) await Effect.runPromise(Fiber.interrupt(nav))
      await mounted?.dispose()
    },
  }
}
