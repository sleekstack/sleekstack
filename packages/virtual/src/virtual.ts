import {
  observeWindowOffset,
  observeWindowRect,
  type PartialKeys,
  Virtualizer,
  type VirtualizerOptions,
  windowScroll,
} from '@tanstack/virtual-core'
import { type Store, useEffect, useLocal, useRef } from '@sleekstack/ui'
import { Effect } from 'effect'

/** `useWindowVirtualizer`'s options: TanStack's, with the window as the scroll element. */
export type WindowVirtualizerOptions<TItem extends Element> = PartialKeys<
  VirtualizerOptions<Window, TItem>,
  'getScrollElement' | 'observeElementRect' | 'observeElementOffset' | 'scrollToFn'
>

const inBrowser = () => typeof document !== 'undefined'

/**
 * A TanStack `Virtualizer` over the window's scroll for the running component: `getVirtualItems()` are the rows to
 * render. The same instance on every run, with the run's options; a scroll or resize that changes the rows re-runs the
 * component. Until it is mounted it lays out `options.initialRect`, so the server and the first browser run render the
 * same rows.
 *
 * `list` is the list's element: after each commit its `[data-index]` children are measured (and followed as they
 * resize), and its offset from the top of the page is the `scrollMargin`.
 */
export const useWindowVirtualizer = <TItem extends Element>(
  options: WindowVirtualizerOptions<TItem>,
  list: { readonly current: Element | null },
): Effect.Effect<Virtualizer<Window, TItem>, never, Store> =>
  Effect.gen(function* () {
    const [, rerender] = yield* useLocal(0)
    const ref = yield* useRef<{ virtualizer: Virtualizer<Window, TItem>; margin: number }>(null)
    const resolved = (margin: number): VirtualizerOptions<Window, TItem> => ({
      getScrollElement: () => (inBrowser() ? window : null),
      observeElementRect: observeWindowRect,
      observeElementOffset: observeWindowOffset,
      scrollToFn: windowScroll,
      initialOffset: () => (inBrowser() ? window.scrollY : 0),
      scrollMargin: margin,
      ...options,
      onChange: (v, sync) => {
        rerender((n) => n + 1)
        options.onChange?.(v, sync)
      },
    })
    const state = (ref.current ??= { virtualizer: new Virtualizer(resolved(0)), margin: 0 })
    const virtualizer = state.virtualizer
    virtualizer.setOptions(resolved(state.margin))
    yield* useEffect(() => virtualizer._didMount(), [])
    yield* useEffect(() => {
      virtualizer._willUpdate()
      const el = list.current
      if (!el) return
      const attr = virtualizer.options.indexAttribute
      el.querySelectorAll(`[${attr}]`).forEach((row) => virtualizer.measureElement(row as TItem))
      const margin = Math.round(el.getBoundingClientRect().top + window.scrollY)
      if (options.scrollMargin === undefined && margin !== state.margin) {
        state.margin = margin
        virtualizer.setOptions(resolved(margin))
        rerender((n) => n + 1)
      }
    })
    return virtualizer
  })
