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
| `deferred` on a page                       | By default, `handle` streams the Page while these Loaders fill its `<Pending stream>` boundaries. For export, `settle: true` waits for them and renders one document with final Metadata. |
| `ErrorBoundary`, `ErrorProps`, `Retry`     | Renders a fallback with `{ error, retry }` when its children fail; `error.tsx` uses it     |
| `Metadata`, `MetadataExport`, `MetadataHead` | A page's title, description, canonical and Open Graph tags, as `Head` tags          |
| `HEAD_HEADER`                              | The initial head for the document wrapper. On Streamed pages this covers the shell only.   |
| `revalidate`, `staticParams` on a page     | `revalidate` controls freshness. `staticParams` selects paths to prepare. Return `[{}]` for Home. `revalidate` alone does not select a path for prerendering. |
| `revalidateOf`, `staticPaths`, `fill`      | Read a path's freshness setting, enumerate neutral paths or fill one pattern. `staticPaths(router, name)` limits enumeration to one Page after the export access check. Omit `name` to enumerate all Pages for prerendering.        |
| `Slot`, `Slots`, `Intercept`               | An Intercepting route overrides the layout's matching Slot. Otherwise the routed pathname selects a candidate, the optional default or nothing.   |
| `onPageShown(key, work)` | Runs the last Effect per key after a successful nonstreamed GET or a browser navigation that finishes mounting. Preparation, hydration and later updates do not run it. |
| `handle` | Renders a Page. `onOutcome` reports the render result. `onCompletion` supplies a check for the complete body and required Loader data. `start` uses both before sharing a stream. |
| `Locale`, `locale` option | Language selected by a Locale domain. Pass the same locale to `handle` and `startRouter` with an empty `base` so links and redirects stay on the current host without a prefix. |
| `Base`, `withBase`, `stripBase`, `base` option | The locale segment the pages sit under: `handle` and `startRouter` route without it, `Link` and redirects put it back |

A Shared page can send the Loading page before its Deferred loaders finish. A 200 shell alone is insufficient for reuse. A failed Loader can leave a visible fallback even though the HTTP status stays 200. A hit replays the complete body with its swaps, Metadata and hydration data without running the Page's Loaders again.

A Slot matches on the server and in the browser. Its parameters apply only inside its Component. The routed Page owns the Loaders, Metadata and status. A direct request for an intercepted URL opens the target Page.

`onPageShown` reports a render, not proof that someone saw the Page. It skips marked prefetch and prerender requests and direct streamed responses. Failures are logged. Conduit registers by article id and uses `after()` on the server for the database write.
