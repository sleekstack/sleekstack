# @sleekstack/virtual

TanStack Virtual bound to `@sleekstack/ui` components. A guide is at [`/docs/virtual`](../../apps/docs/content/docs/virtual.mdx); `apps/realworld/app/_feed.tsx` (the infinite Global Feed) is the example. TanStack's own types come from `@tanstack/virtual-core`.

| Export                                | What it does                                                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `useWindowVirtualizer(options, list)` | One `Virtualizer` over the window's scroll per component instance; re-runs the component when its rows change      |
| `WindowVirtualizerOptions`            | TanStack's options without the scroll element's                                                                   |
