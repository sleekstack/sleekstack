# @sleekstack/start

The server entry. `start({ router, services })` returns `{ fetch }`, which answers RPC calls (`POST /_sleek/fn/<id>`), Controllers and pages. The RPC Files, Layer Files and Controllers (`route.ts` files in the app directory, as in Next.js) come from `serverServices()` of `@sleekstack/ui-vite`. Every answer carries the security headers, and a cross-site write is refused with 403 ([Security](../../apps/docs/content/docs/security.mdx)). Each request is logged at `Info` with its status and duration, in a server span; `LOG_LEVEL` sets the minimum level ([Observability](../../apps/docs/content/docs/observability.mdx)). Guides: [Server](../../apps/docs/content/docs/server.mdx) and [Controllers](../../apps/docs/content/docs/controllers.mdx).

| Export                                                    | What it is                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------- |
| `start`, `Start`, `StartOptions`                          | The server entry                                                          |
| `CorsOptions`, `defaultContentSecurityPolicy`                              | The `cors` option's paths, and the default Content Security Policy        |
| `middleware`, `Middleware`, `MiddlewareResult`, `redirectResponse`         | A root `middleware.ts`: answer, rewrite or add headers before routing     |
| `sitemap`, `robots`, `manifest`                                            | The answers of the site files' Controllers: XML sitemap, `robots.txt`, web app manifest |
| `pageCache`, `PageCacheOptions`, `PageStore`, `prerender()`               | Shared pages: signed-out renders kept in the `Cache`; a session gets `private, no-store` |
| `serve(app, { client })` from `@sleekstack/start/node`                    | The production Node server: the client build's files, else `app.fetch`, pages inside its `index.html` |
| `inDocument`, `toRequest`, `send` from `@sleekstack/start/node`           | A page answer inside a document, and Node requests and responses as web ones |
| `bases`                                                                   | Locale segments (`['/de']`): a page under one is routed without it and reads it as `Base` |
| `RedirectRule`, `PathRule`, `HeaderRule`                                   | The `redirects`, `rewrites` and `headers` options: static rules before middleware |
| `openApi`, `openApiJson`, `openApiViewer`, `openApiOf`    | The OpenAPI 3.1 document of the Controllers, as data, JSON or a page      |
| `OpenApiOptions`, `OpenApiDocument`                       | Its title, version and path prefix; the document's type                   |
| `RpcWrap`, `Wrap`                                         | The type of an RPC File's `wrap` and of a `_defaults.ts` `wrap`           |
| `Controller`, `Gen`                                       | A class Controller and its method's return type                           |
| `Request`, `Cookies`, `ResponseStatus`                    | The request, its cookies and the response status, as services            |
| `after(work)`, `After`                                    | Runs `work` once the response is ready; a failure is logged, never sent    |
| `clientAddress`                                           | The client's address: the last `X-Forwarded-For` entry                     |
| `BodyTooLarge`, `InvalidPathEncoding`, `MethodNotAllowed`, `UnsupportedMediaType` | A Controller's request failures, handled in `wrap` |
| `NetworkError`, `DecodeError` (`/client`)                 | How an RPC call fails in the browser                                      |
| `formPost(Service, method)` (`/client`)                   | A submit button's no-JavaScript fallback: posts the form to `/_sleek/form/<id>` |
