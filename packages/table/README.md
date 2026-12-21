# @sleekstack/table

TanStack Table bound to `@sleekstack/ui` components. A guide is at [`/docs/table`](../../apps/docs/content/docs/table.mdx); `apps/realworld/app/(guarded)/settings/_my-articles.tsx` (sort, filter, select and bulk delete) is the example. Features, column helpers and row models come from `@tanstack/table-core`.

| Export              | What it does                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| `useTable(options)` | One `Table` per Component instance. State changes re-run the Component with the current options. |

In My articles, `TitleHeader` and `TitleLink` render inside native cells. Published and Favorites use functions that return cells directly. Both keep `th` and `td` directly under `tr`.
