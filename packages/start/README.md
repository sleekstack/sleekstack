# @sleekstack/start

The server entry. `start({ router, services })` returns `{ fetch }`, which answers RPC calls (`POST /_sleek/fn/<id>`), Controllers and pages. The RPC Files, Layer Files and Controllers (`route.ts` files in the app directory, as in Next.js) come from `serverServices()` of `@sleekstack/ui-vite`. Every answer carries the security headers, and a cross-site write is refused with 403 ([Security](../../apps/docs/content/docs/security.mdx)). Each request is logged at `Info` with its status and duration, in a server span; `LOG_LEVEL` sets the minimum level ([Observability](../../apps/docs/content/docs/observability.mdx)). Guides: [Server](../../apps/docs/content/docs/server.mdx) and [Controllers](../../apps/docs/content/docs/controllers.mdx).

| Export                                                    | What it is                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------- |
| `start`, `Start`, `StartOptions`                          | The server entry                                                          |
| `CorsOptions`, `defaultContentSecurityPolicy`                              | The `cors` option's paths, and the default Content Security Policy        |
| `openApi`, `openApiJson`, `openApiViewer`, `openApiOf`    | The OpenAPI 3.1 document of the Controllers, as data, JSON or a page      |
| `OpenApiOptions`, `OpenApiDocument`                       | Its title, version and path prefix; the document's type                   |
| `RpcWrap`, `Wrap`                                         | The type of an RPC File's `wrap` and of a `_defaults.ts` `wrap`           |
| `Controller`, `Gen`                                       | A class Controller and its method's return type                           |
| `Request`, `Cookies`, `ResponseStatus`                    | The request, its cookies and the response status, as services            |
| `clientAddress`                                           | The client's address: the last `X-Forwarded-For` entry                     |
| `BodyTooLarge`, `InvalidPathEncoding`, `MethodNotAllowed`, `UnsupportedMediaType` | A Controller's request failures, handled in `wrap` |
| `NetworkError`, `DecodeError` (`/client`)                 | How an RPC call fails in the browser                                      |
