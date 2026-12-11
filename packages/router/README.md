# @sleekstack/router

File routes, loaders and links. The pages come from the app directory through `virtual:sleekstack/routes` (see `@sleekstack/ui-vite`). Guide: [Routing](../../apps/docs/content/docs/routing.mdx).

| Export                                     | What it does                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `router({ table, pages, notFound })`       | The app's router, shared by the server and the browser                                    |
| `startRouter(router, { layer, container, store })` | Hydrates the server's page and handles navigation                                 |
| `loader(key, schema, effect)`, `Loader`    | A named Effect whose result is rendered on the server and sent with the page              |
| `useLoader(loader)`, `Loaders`             | Reads a loader in a component or another loader                                          |
| `Route`                                    | The matched route as a service: `name`, `params`, `pathname`, `search`                    |
| `redirect(path)`, `notFound()`             | End a loader or action in another page or the 404 page                                    |
| `Link`, `LinkProps`                        | An `<a>` the router handles; prefetches the target's `loaders` and `code` on hover        |
| `deferred` on a page                       | Loaders the server does not wait for: `handle` streams the page, and they fill its `<Pending stream>` boundaries |
| `ErrorBoundary`, `ErrorProps`, `Retry`     | Renders a fallback with `{ error, retry }` when its children fail; `error.tsx` uses it     |
| `Metadata`, `MetadataExport`, `MetadataHead` | A page's title, description, canonical and Open Graph tags, as `Head` tags          |
| `HEAD_HEADER`                              | The response header `handle` puts the page's head tags in, for the document wrapper   |
| `revalidate`, `staticParams` on a page     | Shares its signed-out render through `start`'s page cache; the params a prerender renders |
| `revalidateOf`, `staticPaths`, `fill`      | A path's `revalidate`; every `staticParams` path; a pattern filled with params        |
| `Slot`, `Slots`, `Intercept`               | A layout's `@name` slot, and the intercepting routes `router({ intercepts })` takes   |
| `handle`                                   | Renders a page for a request; `start` calls it                                            |
| `Base`, `withBase`, `stripBase`, `base` option | The locale segment the pages sit under: `handle` and `startRouter` route without it, `Link` and redirects put it back |
