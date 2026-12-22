import { applyStreamed, hydrateMount, type Mounted, mount, type Node, type Store } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Cause, Effect, Exit, Fiber, Layer, Option } from 'effect'
import { type Match, match, routeLayer, type RouteTable } from './index.js'
import { type Held, keyOf, Loaders, VisitLoaders, withLoaders } from './loader.js'
import { Retry } from './boundary.js'
import {
  type AppLayer,
  controlOf,
  CurrentRouter,
  loadPage,
  NotFound,
  type PageCode,
  PageShown,
  type Outlet,
  suffix,
  Redirect,
  resolve,
  type Router,
  view,
} from './resolve.js'
import { Base, Locale, SiteOrigin, stripBase, withBase } from './base.js'
import { slotKey, Slots } from './slots.js'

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
  readonly locale?: string
  /** The site's public origin, read as `SiteOrigin`. Default the page's. */
  readonly origin?: string
}

/** A started router: `navigate` pushes once, on pending display or completion. The latest visit wins. */
export interface Navigation {
  navigate(href: string): Promise<void>
  dispose(): Promise<void>
}

type Mode = 'push' | 'replace' | 'pop'

const VisitChild = ({ children }: { children: Effect.Effect<Node, any, any> }) => children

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
  applyStreamed(container)
  const hydrate = container.hasChildNodes()
  const marker = container.querySelector<HTMLTemplateElement>(':scope > template[data-sleek-rewrite]')
  const notFound = container.querySelector(':scope > template[data-sleek-not-found]')
  let rewritten = marker ? decodeURIComponent(marker.dataset.sleekRewrite!) : undefined
  const prefix = marker ? decodeURIComponent(marker.dataset.sleekBase!) : (opts.base ?? '')
  marker?.remove()
  notFound?.remove()
  const base = Layer.mergeAll(
    opts.layer ?? Layer.empty,
    Layer.succeed(Base, prefix),
    Layer.succeed(Locale, opts.locale),
    Layer.succeed(SiteOrigin, opts.origin ?? location.origin),
    Layer.succeed(CurrentRouter, r),
  )
  const previews = new Map<string, Held>()
  const initial = new VisitLoaders(previews)
  const retry = (visit?: Visit) => {
    const target = rewritten ?? visit?.hop ?? here(location) + location.hash
    const keepAddress = rewritten !== undefined
    return Effect.suspend(() =>
      current === visit && !disposed ? Effect.promise(() => go(target, 'replace', keepAddress)) : Effect.void,
    )
  }
  const loaders = (results: Map<string, Held>, visit?: Visit) =>
    Layer.merge(withLoaders(results).pipe(Layer.provideMerge(base)), Layer.succeed(Retry, retry(visit)))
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
  let disposed = false
  type Visit = {
    results: VisitLoaders
    scope: PageShown
    reserved?: string
    mode: Mode
    href: string
    hop: string
    fiber?: Fiber.Fiber<void, unknown>
    cancel?: () => void
  }
  let current: Visit | undefined
  let mounted: Mounted | undefined
  // The routed page shown (not an intercepted one in a slot): what an intercepting route keeps on screen.
  type Committed = { readonly code: PageCode; readonly match: Match; readonly results: Map<string, Held> }
  let page: Committed | undefined
  // A retained layout still reads the results of the visit that mounted it.
  let owners: Committed[] = []
  let outlets = new Map<number, Outlet>()
  const shared = (next: Committed, pending?: number) => {
    const after = next.code.chain?.wraps
    if (!after?.some((w) => w.kind === 'loading')) return 0
    let depth = 0
    for (let i = 0; i < (pending ?? after.length); i++) {
      const w = after[i]!
      const owner = owners[i]
      if (
        !owner ||
        owner.code.chain?.wraps[i]?.id !== w.id ||
        w.slots?.length ||
        w.params?.some((k) => owner.match.params[k] !== next.match.params[k])
      )
        break
      if (
        pending === undefined &&
        w.loaders?.some((l) => {
          const old = owner.results.get(keyOf(l, owner.match.pathname))
          const fresh = next.results.get(keyOf(l, next.match.pathname))
          return !old || !fresh || fresh.failure || JSON.stringify(old.encoded) !== JSON.stringify(fresh.encoded)
        })
      )
        break
      if (outlets.has(i + 1)) depth = i + 1
    }
    return depth
  }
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
      i && {
        router: { table: { [i.path]: i.path }, pages: { [i.path]: i.page }, notFound: r.notFound },
        slot: slotKey(i.slot, i.owner),
      }
    )
  }

  const report = opts.onError ?? ((cause: Cause.Cause<unknown>) => globalThis.reportError?.(Cause.squash(cause)))
  const onError = (cause: Cause.Cause<unknown>) => {
    if (disposed) return
    const c = controlOf(cause)
    if (c instanceof Redirect) void go(c.to, 'push')
    else if (c instanceof NotFound) {
      owners = []
      page = undefined
      outlets.clear()
      void show(r.notFound())
    } else report(cause)
  }
  const show = async (app: Effect.Effect<Node, any, any>, route?: Layer.Layer<any>, rec = current) => {
    const layer = loaders(rec?.results ?? initial, rec)
    const handle = await mount(app, { container, layer: route ? Layer.merge(layer, route) : layer, onError, store })
    if (disposed || current !== rec) await handle.dispose()
    else mounted = handle
  }

  let childKey = 0
  const display = (dest: Committed, rec: Visit, pending?: number) => {
    const depth = shared(dest, pending)
    const replace = outlets.get(depth)
    outlets = new Map([...outlets].filter(([i]) => i <= depth))
    owners = dest.code.chain?.wraps.slice(0, pending).map((_, i) => (i < depth ? owners[i]! : dest)) ?? []
    const route = routeLayer(dest.match)
    if (!replace) return show(view(dest.code, outlets, pending, rec.scope), route, rec)
    const hop = rec.hop
    const child = suffix(dest.code, depth, outlets, pending, rec.scope).pipe(
      Effect.provide(route),
      Effect.provideService(Loaders, dest.results),
      Effect.provideService(Retry, retry(rec)),
    )
    // A shared outlet must not reuse the previous Page's Pending content or local state.
    const next = jsx(VisitChild, { children: child }, ++childKey)
    return replace(Effect.suspend(() => (current === rec && rec.hop === hop ? next : Effect.interrupt)))
  }

  const go = (href: string, mode: Mode, keepAddress = false): Promise<void> => {
    if (disposed) return Promise.resolve()
    scrolls.set(key, scrollY)
    if (mode === 'pop') key = history.state?.key ?? newKey()
    const previous = current
    const results = new VisitLoaders(previews)
    const rec: Visit = { mode, href, hop: href, results, scope: new PageShown() }
    current = rec
    previous?.scope.discard()
    previous?.cancel?.()
    if (previous?.fiber) Effect.runFork(Fiber.interrupt(previous.fiber))

    const intercept = keepAddress ? undefined : interceptOf(href)
    const under = page
    const matched = (code: PageCode, match: Match, hop: string) => {
      rec.hop = hop
      const wraps = code.chain?.wraps
      if (current !== rec || !wraps || intercept || !mounted) return
      const index = wraps.map((w) => w.kind).lastIndexOf('loading')
      if (index < 0) return
      const dest = { code, match, results }
      const guards = new Set(wraps.slice(shared(dest, index), index).flatMap((w) => w.loaders ?? []))
      const schedule = () => {
        const paint = () => {
          if (current !== rec || rec.hop !== hop || !rec.cancel) return
          rec.cancel = undefined
          if (rec.mode === 'push' && !rec.reserved) {
            key = rec.reserved = newKey()
            history.pushState({ key }, '', withBase(prefix, hop))
          }
          void display(dest, rec, index).catch((error) => {
            if (current === rec && rec.hop === hop) report(Cause.die(error))
          })
        }
        if (typeof requestAnimationFrame === 'function') {
          const frame = requestAnimationFrame(paint)
          rec.cancel = () => cancelAnimationFrame(frame)
        } else {
          const timer = setTimeout(paint, 0)
          rec.cancel = () => clearTimeout(timer)
        }
      }
      if (!guards.size) schedule()
      return (l: Parameters<typeof keyOf>[0]) => {
        if (guards.delete(l) && !guards.size) schedule()
      }
    }
    const cancelPaint = () => {
      rec.cancel?.()
      rec.cancel = undefined
    }
    const run = Effect.gen(function* () {
      const exit = yield* Effect.exit(
        Effect.provide(
          resolve(intercept?.router ?? r, rec.href, location.origin, false, matched, () => {
            cancelPaint()
            results.clear()
          }),
          Layer.merge(Layer.succeed(Loaders, results), base),
        ),
      )
      cancelPaint()
      if (current !== rec) return
      // A `RedirectLoop` or defect; a loader's error fails the page render.
      if (Exit.isFailure(exit)) return report(exit.cause)
      const res = exit.value
      rec.hop = res.href
      if (res._tag === 'External') return location.assign(res.href)
      const shownHref = withBase(prefix, res.href)
      rewritten = keepAddress && res.href === href ? href : undefined
      if (mode === 'push' && !rec.reserved) history.pushState({ key: (key = newKey()) }, '', shownHref)
      else if (rewritten === undefined && (rec.reserved || mode === 'replace' || res.href !== href))
        history.replaceState({ key }, '', shownHref)

      if (res._tag !== 'Page' || 'error' in res) rec.scope.discard()
      // Intercepted: the page shown stays, with the intercepting page (under its own route) in the slot.
      const slotted =
        intercept && under && res._tag === 'Page'
          ? Effect.provideService(view(under.code), Slots, {
              [intercept.slot]: Effect.provide(
                view(res.code, undefined, undefined, rec.scope),
                routeLayer(res.match),
              ).pipe(Effect.provideService(Loaders, results)),
            }).pipe(Effect.provideService(Loaders, under.results))
          : undefined

      if (!slotted) page = res._tag === 'Page' ? { code: res.code, match: res.match, results } : undefined
      shown = here(location)
      if (slotted || !page) {
        owners = []
        outlets.clear()
        yield* Effect.promise(() => show(slotted ?? r.notFound(), slotted ? routeLayer(under!.match) : undefined, rec))
      } else {
        const dest = page
        yield* Effect.promise(() => display(dest, rec))
      }
      if (current !== rec) return

      scrollTo(0, mode === 'pop' ? (scrolls.get(key) ?? 0) : 0)
    })
    const fiber = (rec.fiber = Effect.runFork(Effect.onError(run, () => Effect.sync(() => rec.scope.discard()))))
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
    if (address !== shown || target !== rewritten || (history.state?.key && history.state.key !== key))
      void go(target ?? address + location.hash, 'pop', target !== undefined)
  }
  // Server markup is hydrated once its page's code is loaded, so the first render matches it. The router listens only
  // after that load: until then a link click is the browser's to follow, as before any script ran.
  const target = rewritten === undefined ? undefined : new URL(rewritten, location.origin)
  const first = notFound
    ? Option.none()
    : match(
        r.table,
        target?.pathname ?? local(location.pathname) ?? location.pathname,
        target?.search ?? location.search,
      )
  const firstCode =
    hydrate && Option.isSome(first) ? await Effect.runPromise(loadPage(r.pages[first.value.name]!)) : undefined
  if (firstCode && Option.isSome(first)) page = { code: firstCode, match: first.value, results: initial }
  owners = firstCode?.chain?.wraps.map(() => page!) ?? []
  const app = !hydrate ? undefined : firstCode ? view(firstCode, outlets) : r.notFound()
  container.addEventListener('click', onClick)
  addEventListener('popstate', onPop)

  if (app) {
    // The server already settled the loaders and sent their results: adopt its DOM without running them again.
    const layer = Option.isSome(first) ? Layer.merge(loaders(initial), routeLayer(first.value)) : loaders(initial)
    mounted = await hydrateMount(app, { container, layer, onError, store })
  } else await go(here(location) + location.hash, 'replace')

  return {
    navigate: (href) => go(href, 'push'),
    dispose: async () => {
      container.removeEventListener('click', onClick)
      removeEventListener('popstate', onPop)
      disposed = true
      const last = current
      current = undefined
      last?.scope.discard()
      last?.cancel?.()
      if (last?.fiber) await Effect.runPromise(Fiber.interrupt(last.fiber))
      await mounted?.dispose()
    },
  }
}
