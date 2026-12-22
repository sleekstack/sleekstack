# @sleekstack/pacer

TanStack Pacer bound to `@sleekstack/ui` components. A guide is at [`/docs/pacer`](../../apps/docs/content/docs/pacer.mdx); `apps/realworld/app/(guarded)/editor/_editor.tsx` (throttled draft saves) and `apps/realworld/app/_home.tsx` (debounced tag search) are the examples. TanStack's own classes come from `@tanstack/pacer`.

| Export                      | What it does                                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `useDebouncer(fn, options)` | One `Debouncer` per component instance, calling the latest run's `fn`; a pending call runs on removal |
| `useThrottler(fn, options)` | One `Throttler` per component instance, the same way                                                  |
