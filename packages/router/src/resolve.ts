import { type Child, type Node, Pending, useEffect, useLocal, type Store, type Transfer } from '@sleekstack/ui'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Cause, Context, Data, Effect, type Layer, Option, Result } from 'effect'
import { match, type Route, routeLayer, type Match, type RouteTable } from './index.js'
import { keyOf, type Loader, Loaders, useLoader } from './loader.js'
import type { Intercept } from './slots.js'

/** Raised by a loader or action: go to `to` instead (R9). Control flow, not a failure. */
export class Redirect extends Data.TaggedError('Redirect')<{ readonly to: string }> {}
/** Raised by a loader or action: render the router's not-found page (404 on the server). */
export class NotFound extends Data.TaggedError('NotFound')<{}> {}
/** More than `MAX_REDIRECTS` redirects in a row while resolving one navigation (R15). */
export class RedirectLoop extends Data.TaggedError('RedirectLoop')<{ readonly to: string }> {}

/** A page's lazy code failed to load, or its module had no `render`. */
export class LazyLoadError extends Data.TaggedError('LazyLoadError')<{ readonly cause: unknown }> {}

export const redirect = (to: string): Effect.Effect<never, Redirect> => Effect.fail(new Redirect({ to }))
export const notFound = (): Effect.Effect<never, NotFound> => Effect.fail(new NotFound())

/** Redirects followed in one navigation before it fails with `RedirectLoop`. */
export const MAX_REDIRECTS = 10

export class PageShown {
  static readonly current = Context.Reference<PageShown | undefined>('@sleekstack/router/PageShown', {
    defaultValue: () => undefined,
  })
  private pending: Map<string, Effect.Effect<void>> | undefined = new Map()

  register(key: string, work: Effect.Effect<void>) {
    this.pending?.set(key, work)
  }

  discard() {
    this.pending = undefined
  }

  release() {
    const pending = this.pending
    this.discard()
    return pending ? Effect.all(pending.values(), { concurrency: 'unbounded', discard: true }) : Effect.void
  }
}

/**
 * Register lazy work from Page content. The last registration per key runs after a successful nonstreamed GET
 * or winning browser mount. Hydration, preparation and subsequent updates do nothing. Use `after` for slow writes.
 */
export const onPageShown = <E, R>(key: string, work: Effect.Effect<void, E, R>): Effect.Effect<void, never, R> =>
  Effect.gen(function* () {
    const scope = yield* PageShown.current
    if (!scope) return
    const services = yield* Effect.context<R>()
    scope.register(
      key,
      work.pipe(
        Effect.provide(services),
        Effect.catchCause((cause) => Effect.logError('onPageShown failed', cause)),
      ),
    )
  })

type Render<R> = Effect.Effect<Node, any, R>
export interface Wrapper<R = any> {
  readonly kind: 'layout' | 'loading' | 'error'
  readonly id: object
  readonly params?: readonly string[]
  readonly slots?: readonly (readonly [string, unknown, string?, ReadonlyArray<unknown>?])[]
  readonly loaders?: ReadonlyArray<Loader<any, any, any, R>>
  readonly wrap: (children: Render<any>) => Render<R>
  readonly fallback?: () => Render<R>
}

/**
 * A page's code: renders the route's view; `loaders` run (and settle redirect / not-found) before it shows. `R` is
 * what its render and loaders need; `startRouter` and `handle` take a layer providing it. A JSX render adds nothing to
 * `R`: ui types JSX as requirement-free, so a component's services are checked by `sleekstack check`, not here.
 */
export interface PageCode<R = any> {
  readonly render: () => Effect.Effect<Node, any, R>
  readonly chain?: {
    readonly wraps: readonly Wrapper<R>[]
    readonly leaf: () => Render<R>
  }
  readonly loaders?: ReadonlyArray<Loader<any, any, any, R>>
  /** Shown while a loader the page reads is still loading; the router wraps the page in `Pending` with it. */
  readonly fallback?: Child
  /**
   * Loaders among `loaders` a server render does not wait for: the page reads them inside a `<Pending stream>`, and
   * `handle` streams the response, sending that boundary when they resolve. The browser still runs them before it shows
   * the page. A `loading` file makes its pages' own loaders deferred.
   */
  readonly deferred?: ReadonlyArray<Loader<any, any, any, R>>
  /**
   * The page's signed-out render may be shared: `start`'s page cache keeps it this many seconds, or until it is
   * revalidated (`false`). A request with a session never reads or writes it. Default: `false` with `staticParams`,
   * else not shared.
   */
  readonly revalidate?: number | false
  /** The params `staticPaths` (and `prerender` in `@sleekstack/start`) render this page with ahead of any request. */
  readonly staticParams?: Effect.Effect<ReadonlyArray<Readonly<Record<string, string>>>, any, R>
}

/**
 * A page: its code, or a `load` that imports it. The router loads a page with `load` and no `render` once, before
 * its loaders run or it renders; concurrent navigations share the load, and a rejected one is tried again next time.
 */
export type Page<R = any> = PageCode<R> | { readonly load: () => Promise<PageCode<R>> }

const loaded = new WeakMap<Page, PageCode>()
const loading = new WeakMap<Page, Promise<PageCode>>()

/** `page`'s code, loading it once; a rejected load (or one without `render`) fails with `LazyLoadError`, uncached. */
const codeOf = (page: Page): Effect.Effect<PageCode, LazyLoadError> =>
  Effect.suspend(() => {
    if ('render' in page) return Effect.succeed(page)
    const done = loaded.get(page)
    if (done) return Effect.succeed(done)
    let p = loading.get(page)
    if (!p) {
      // A `load` that throws synchronously rejects like one whose import fails.
      p = new Promise<PageCode>((ok) => ok(page.load()))
        .then((c) => {
          if (typeof c?.render !== 'function') throw new TypeError('@sleekstack/router: loaded page has no render')
          loaded.set(page, c)
          return c
        })
        .finally(() => loading.delete(page))
      loading.set(page, p)
    }
    // Not tied to this fiber: an interrupted navigation stops waiting, the load goes on for the others sharing it.
    const shared = p
    return Effect.tryPromise({ try: () => shared, catch: (cause) => new LazyLoadError({ cause }) })
  })

const failed = (e: LazyLoadError): PageCode => ({ render: () => Effect.fail(e) })

/** `page`'s code, or one whose render fails with the load's `LazyLoadError`. */
export const loadPage = (page: Page): Effect.Effect<PageCode> =>
  Effect.catch(codeOf(page), (e) => Effect.succeed(failed(e)))

export type Outlet = (child: Render<any>) => Promise<void>

// The server emits the same reactive host that hydration subscribes to.
const OutletChild = function* ({ initial, install }: { initial: Render<any>; install?: (set: Outlet) => void }) {
  const [child, set] = yield* useLocal(initial)
  install?.((next) => new Promise<void>((done) => set(Effect.ensuring(next, Effect.sync(done)))))
  return yield* child
}

// A mount can finish with only a Pending fallback. Commit inside the destination, never around its fallback.
const Destination = function* ({ scope, children }: { scope: PageShown; children: Render<any> }) {
  const node = yield* Effect.provideService(children, PageShown.current, scope)
  yield* useEffect(() => {
    Effect.runFork(scope.release())
  }, [scope])
  return node
}

export const suffix = (
  page: PageCode,
  start: number,
  outlets?: Map<number, Outlet>,
  pending?: number,
  scope?: PageShown,
) => {
  const content = () => {
    const children = page.chain ? page.chain.leaf() : page.render()
    return scope ? jsx(Destination, { scope, children }) : children
  }
  if (!page.chain) return content()
  const { wraps } = page.chain
  let child = pending === undefined ? content() : wraps[pending]!.fallback!()
  for (let i = (pending ?? wraps.length) - 1; i >= start; i--) {
    const w = wraps[i]!
    if (w.kind === 'layout') {
      child = jsx(OutletChild, { initial: child, install: (set: Outlet) => outlets?.set(i + 1, set) })
    }
    if (pending === undefined || w.kind !== 'loading') child = w.wrap(child)
  }
  return child
}

/** The routed page under its `Pending`: a loader read suspends to `fallback`; its error fails the render. */
export const view = (
  page: PageCode,
  outlets?: Map<number, Outlet>,
  pending?: number,
  scope?: PageShown,
): Effect.Effect<Node, never, never> =>
  jsx(Pending, { fallback: page.fallback, children: suffix(page, 0, outlets, pending, scope) })

/**
 * A route table with a page per route and the page shown when nothing matches; `R` is what the pages need beyond
 * `Route` (which the router provides to matched pages) plus everything `notFound` needs.
 */
export interface Router<T extends RouteTable = RouteTable, R = any> {
  readonly table: T
  readonly pages: { readonly [K in keyof T]: Page<R> }
  readonly notFound: () => Effect.Effect<Node, any, R>
  /** Intercepting routes, applied to navigations in the browser only. */
  readonly intercepts?: ReadonlyArray<Intercept>
}

// `Route` is provided around matched pages only, so it is dropped here and kept in what `notFound` needs.
type CodeNeeds<P> =
  | (P extends { readonly render: () => Effect.Effect<any, any, infer R> } ? R : never)
  | (P extends { readonly chain: { readonly leaf: () => Render<infer R> } } ? R : never)
  | (P extends { readonly chain: { readonly wraps: ReadonlyArray<Wrapper<infer R>> } } ? R : never)
  | (P extends { readonly loaders: ReadonlyArray<Loader<any, any, any, infer R>> } ? R : never)
type PageNeeds<P> = Exclude<
  CodeNeeds<P> | (P extends { readonly load: () => Promise<infer C> } ? CodeNeeds<C> : never),
  Route
>

/** The running router: `startRouter` sets it, so a `Link` without `table` prefetches from its routes. */
export const CurrentRouter = Context.Reference<Router | undefined>('@sleekstack/router/CurrentRouter', {
  defaultValue: () => undefined,
})

/** Services the router provides around every page, the not-found page included; an app's layer never has to. */
export type RouterProvided = Loaders | Transfer | Store

/** What a router's pages, loaders and not-found page need from the app's layer. */
export type Requirements<R> = Exclude<R, RouterProvided>

/**
 * The app layer option of `startRouter` and `handle`: required and checked when the pages need services, optional
 * when they need none (or when the router's requirements are not tracked, as for a `Router` annotated without `R`).
 */
export type AppLayer<R> = 0 extends 1 & R
  ? { readonly layer?: Layer.Layer<any, any, never> }
  : [Requirements<R>] extends [never]
    ? { readonly layer?: Layer.Layer<any, any, never> }
    : { readonly layer: Layer.Layer<Requirements<R>, any, never> }

/** Identity that keeps the table literal, checks there is a page per route, and infers what the pages need. */
export const router = <const T extends RouteTable, P extends { readonly [K in keyof T]: Page }, N = never>(r: {
  readonly table: T
  readonly pages: P
  readonly notFound: () => Effect.Effect<Node, any, N>
  readonly intercepts?: ReadonlyArray<Intercept>
}): Router<T, PageNeeds<P[keyof P]> | N> => r as Router<T, PageNeeds<P[keyof P]> | N>

export type Resolved =
  | {
      readonly _tag: 'Page'
      readonly match: Match
      readonly href: string
      /** The page's loaded code; its render fails with the `LazyLoadError` when its load was rejected. */
      readonly code: PageCode
      readonly error?: unknown
    }
  | { readonly _tag: 'NotFound'; readonly href: string }
  | { readonly _tag: 'External'; readonly href: string }

export const isControl = (e: unknown): e is Redirect | NotFound => e instanceof Redirect || e instanceof NotFound

/** The redirect or not-found in `cause`, also when a renderer reported it wrapped as a defect. */
export const controlOf = (cause: Cause.Cause<unknown>): Redirect | NotFound | undefined => {
  const e = Cause.findErrorOption(cause)
  if (Option.isSome(e)) return isControl(e.value) ? e.value : undefined
  const d = Cause.findDefect(cause)
  if (Result.isFailure(d)) return undefined
  return Cause.isCause(d.success) ? controlOf(d.success) : isControl(d.success) ? d.success : undefined
}

// Runs `l`; a failure other than control flow is held for the page's read to replay (so the loader runs once) and
// returned as the page's error.
const run = (l: Loader<any, any, any, any>, pathname: string) =>
  Effect.catchCause(Effect.as(useLoader(l), Option.none<unknown>()), (cause) => {
    if (Cause.hasInterruptsOnly(cause)) return Effect.interrupt
    const ctl = controlOf(cause)
    if (ctl) return Effect.fail(ctl)
    const e = Cause.findErrorOption(cause)
    return Effect.flatMap(Loaders, (all) =>
      Effect.as(
        Effect.sync(() => all.set(keyOf(l, pathname), { failure: cause, readers: 0 })),
        Option.some(Option.isSome(e) ? e.value : Cause.squash(cause)),
      ),
    )
  })

/**
 * Matches `href`, loads its page's code and runs its loaders into `Loaders`, following redirects; `streaming` skips the
 * page's `deferred` ones. A rejected code load or a loader's error is the page's `error`; fails only with
 * `RedirectLoop` past `MAX_REDIRECTS`. Interrupting it interrupts the loaders it started; a code load goes on for
 * others sharing it.
 */
export const resolve = (
  r: Router,
  href: string,
  origin: string,
  streaming = false,
  matched?: (code: PageCode, match: Match, href: string) => ((loader: Loader<any, any, any, any>) => void) | undefined,
  redirecting?: () => void,
): Effect.Effect<Resolved, unknown, Loaders> =>
  Effect.gen(function* () {
    for (let hops = 0; ; hops++) {
      const url = new URL(href, origin)
      if (url.origin !== origin) return { _tag: 'External', href } as const
      const m = match(r.table, url.pathname, url.search)
      if (Option.isNone(m)) return { _tag: 'NotFound', href } as const
      const code = yield* Effect.result(codeOf(r.pages[m.value.name]!))
      if (code._tag === 'Failure')
        return { _tag: 'Page', match: m.value, href, code: failed(code.failure), error: code.failure } as const
      const { loaders = [], deferred = [] } = code.success
      const blocking = streaming ? loaders.filter((l) => !deferred.includes(l)) : loaders
      const ready = matched?.(code.success, m.value, href)
      const loads = Effect.forEach(
        blocking,
        (l) => {
          const read = run(l, url.pathname)
          return ready
            ? Effect.tap(read, (error) =>
                Effect.sync(() => {
                  if (Option.isNone(error)) ready(l)
                }),
              )
            : read
        },
        { concurrency: 'unbounded' },
      )
      const step = yield* loads.pipe(Effect.provide(routeLayer(m.value)), Effect.result)
      if (step._tag === 'Success') {
        const error = step.success.find(Option.isSome)
        return {
          _tag: 'Page',
          match: m.value,
          href,
          code: code.success,
          ...(error ? { error: error.value } : {}),
        } as const
      }
      const ctl = step.failure as Redirect | NotFound
      if (ctl._tag === 'NotFound') return { _tag: 'NotFound', href } as const
      if (hops >= MAX_REDIRECTS) return yield* new RedirectLoop({ to: ctl.to })
      redirecting?.()
      href = ctl.to
    }
  }) as Effect.Effect<Resolved, unknown, Loaders>
