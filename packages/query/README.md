# @sleekstack/query

[TanStack Query](https://tanstack.com/query) with Effect query functions. Guide: [Queries](../../apps/docs/content/docs/queries.mdx).

| Export                                     | What it does                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| `QueryClientTag`                           | The `QueryClient` as a service                                          |
| `QueryClientLive(config?)`                 | A Layer with a `QueryClient`, for the server                            |
| `effectFn(effect)`                         | An Effect as a `queryFn`                                                |
| `UiQueryClientLive`, `useQuery` (`/ui`)    | The browser's client, and reading a query in a component                |
