import { Effect, Option } from 'effect'
import type { Child, JSX } from '@sleekstack/ui/jsx-runtime'
import { jsx } from '@sleekstack/ui/jsx-runtime'
import { Base, withBase } from './base.js'
import { match, type RouteTable } from './index.js'
import { type Loader, prefetchLoader } from './loader.js'
import { CurrentRouter, loadPage } from './resolve.js'

/** Distributes over a union, so `class` / `className` stay one-of-never-both. */
type OmitEach<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never
/** The `<a>` attributes `Link` passes through: no `href` (re-declared), `children`, `key`, `ref` or event handler (`on*`). */
type AnchorAttrs = OmitEach<JSX.IntrinsicElements['a'], 'href' | 'children' | 'key' | 'ref' | `on${string}`>

/**
 * `Link` props. Without `table` it matches `href` in the running router's routes, loads that page's code and
 * prefetches its loaders (each one's `prefetch` in its place, when it names one). `table`, `code` (the `lazy` import) and `loaders` name them for a `Link` outside a router.
 * Every other non-event anchor attribute (`class`, `id`, `aria-*`, `data-*`, `rel`, `target`, ...) goes to the `<a>`.
 */
export type LinkProps<R> = AnchorAttrs & {
  readonly href: string
  readonly table?: RouteTable
  readonly code?: () => Promise<unknown>
  readonly loaders?: ReadonlyArray<Loader<any, any, any, R>>
  /** `false` turns hover and focus prefetching off. */
  readonly prefetch?: boolean
  readonly children?: Child
}

/**
 * An `<a href>` that prefetches its route's code and loaders on hover or focus (R6), unless `prefetch={false}`.
 * Loads are shared with the page's reads and dropped after a bounded time unread; a prefetch error is silent (R13).
 * A local `href` is put under the render's `Base`.
 */
export const Link = <R>({ table, code, loaders = [], prefetch = true, ...attrs }: LinkProps<R>) =>
  Effect.flatMap(Effect.all([Base, CurrentRouter]), ([base, router]) => {
    const warm = Effect.suspend(() => {
      const routes = table ?? router?.table
      const url = new URL(attrs.href, location.href)
      const m = routes && url.origin === location.origin ? match(routes, url.pathname, url.search) : Option.none()
      if (Option.isNone(m)) return Effect.void
      const warmAll = (ls: ReadonlyArray<Loader<any, any, any, any>>) =>
        Effect.forEach(ls, (l) => prefetchLoader(l, m.value), { discard: true })
      if (table || !router) {
        void code?.().catch(() => {})
        return warmAll(loaders)
      }
      // The page's code names its loaders, so they start once it has loaded.
      return Effect.flatMap(loadPage(router.pages[m.value.name]!), (page) =>
        warmAll([...new Set((page.loaders ?? []).flatMap((l) => (l.prefetch === undefined ? [l] : l.prefetch || [])))]),
      )
    }).pipe(Effect.catchCause(() => Effect.void))
    const a = { ...attrs, href: withBase(base, attrs.href) }
    return jsx('a', prefetch ? { ...a, onMouseEnter: () => warm, onFocus: () => warm } : a)
  })
