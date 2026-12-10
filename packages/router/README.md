# @sleekstack/router

File routes, loaders and links. The pages come from the app directory through `virtual:sleekstack/routes` (see `@sleekstack/ui-vite`). Guide: [Routing](../../apps/docs/content/docs/routing.mdx).

| Export                                     | What it does                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `router({ table, pages, notFound })`       | The app's router, shared by the server and the browser                                    |
| `startRouter(router, { layer, container, store })` | Hydrates the server's page and handles navigation                                 |
| `loader(key, schema, effect)`, `Loader`    | A named Effect whose result is rendered on the server and sent with the page              |
| `useLoader(loader)`, `Loaders`             | Reads a loader in a component or another loader                                          |
| `Route`                                    | The matched route as a service: `name`, `params`, `pathname`                              |
| `redirect(path)`, `notFound()`             | End a loader or action in another page or the 404 page                                    |
| `Link`, `LinkProps`                        | An `<a>` the router handles; prefetches the target's `loaders` and `code` on hover        |
| `handle`                                   | Renders a page for a request; `start` calls it                                            |
