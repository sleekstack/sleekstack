# @sleekstack/table

TanStack Table bound to `@sleekstack/ui` components. A guide is at [`/docs/table`](../../apps/docs/content/docs/table.mdx); `apps/realworld/app/(guarded)/settings/_my-articles.tsx` (sort, filter, select and bulk delete) is the example. Features, column helpers and row models come from `@tanstack/table-core`.

| Export              | What it does                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `useTable(options)` | One `Table` per component instance, given each run's options; its own state changes re-run the component |
