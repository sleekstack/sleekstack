# @sleekstack/start

The server entry. `start({ router, services })` returns `{ fetch }`, which answers RPC calls (`POST /_sleek/fn/<id>`), Controllers and pages. The RPC Files, Layer Files and Controllers (`route.ts` files in the app directory, as in Next.js) come from `serverServices()` of `@sleekstack/ui-vite`. Guides: [Server](../../apps/docs/content/docs/server.mdx) and [Controllers](../../apps/docs/content/docs/controllers.mdx).

| Export                                                    | What it is                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------- |
| `start`, `Start`, `StartOptions`                          | The server entry                                                          |
| `RpcWrap`, `Wrap`                                         | The type of an RPC File's `wrap` and of a `_defaults.ts` `wrap`           |
| `Controller`, `Gen`                                       | A class Controller and its method's return type                           |
| `Request`, `Cookies`, `ResponseStatus`                    | The request, its cookies and the response status, as services            |
| `BodyTooLarge`, `InvalidPathEncoding`, `MethodNotAllowed`, `UnsupportedMediaType` | A Controller's request failures, handled in `wrap` |
| `NetworkError`, `DecodeError` (`/client`)                 | How an RPC call fails in the browser                                      |
