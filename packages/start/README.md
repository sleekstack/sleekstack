# @sleekstack/start

The server entry. `start({ router, services })` returns `{ fetch }`, which answers RPC calls (`POST /_sleek/fn/<id>`), Controllers and pages. The RPC Files, Layer Files and Controllers (`route.ts` files in the app directory) come from `serverServices()` of `@sleekstack/ui-vite`. Every answer carries the security headers, and a cross-site write is refused with 403 ([Security](../../apps/docs/content/docs/security.mdx)). Each request is logged at `Info` with its status and duration, in a server span; `LOG_LEVEL` sets the minimum level ([Observability](../../apps/docs/content/docs/observability.mdx)). Guides: [Server](../../apps/docs/content/docs/server.mdx) and [Controllers](../../apps/docs/content/docs/controllers.mdx).

| Export                                                    | What it is                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------- |
| `start`, `Start`, `StartOptions`                          | The server entry                                                          |
| `resolvePublicValues`, `PublicDeclarations`, `PublicValueError` | Validate declared Public variables before services start. Pass the snapshot to `start({ publicValues })`. Failures identify the key and reason, not the value. |
| `PublicOrigin`, `PublicValues`, `readPublicValues` (`/client`) | Validate an HTTP(S) origin, decode selected overrides over build defaults before hydration and provide the values to the router. |
| `CorsOptions`, `defaultContentSecurityPolicy`                              | The `cors` option's paths, and the default Content Security Policy        |
| `middleware`, `Middleware`, `MiddlewareResult`, `redirectResponse`         | Answer, rewrite or add headers on all paths or selected router patterns     |
| `sitemap`, `sitemapIndex`, `robots`, `manifest`                                            | The answers of the site files' Controllers: XML sitemap or index of them, `robots.txt`, web app manifest |
| `pageCache.prerenderLocales` | Maps languages to configured bases for preparation, for example `{ en: '', de: '/de' }`. Without it, preparation defaults to unprefixed paths. |
| `app.prerender(origin?)` | Returns only the paths stored by this run. |
| `app.prepareExport(origin, paths)` | Checks access and `staticParams` for selected paths, then renders fresh signed-out Pages. Returns `pages` and a guarded `publish` operation for the [export command](../cli/README.md#export-a-snapshot). |
| `app.prerenderReport(origin?)` | Returns each selected path with status `stored` or `failed`. A failed target includes its reason. |
| `pageCache`, `PageCacheOptions`, `PageStore`               | Shared pages stream on a miss and replay only completed public copies. A Session bypasses the store and gets `private, no-store`. |
| `serve(app, { client })` from `@sleekstack/start/node`                    | The production Node server: the client build's files, else `app.fetch`, pages inside its `index.html` |
| `sleekstack-thence <file or package> [arguments]`                          | Runs a built entry (`dist/server/index.js`) or a package's command (`vite`, `vitest`, `sleekstack`) on [thence](https://github.com/sleekstack/thence) instead of Node. The app installs `@sleekstack/thence` |
| `inDocument`, `toRequest`, `send` from `@sleekstack/start/node`           | Wrap a page in a document and adapt Node requests and responses. `inDocument` takes `app.publicTransfer` as its optional third argument and writes nonempty overrides as inert JSON outside the mount. |
| `MiddlewareResult.privateResponse` | Sets `Cache-Control: private, no-store` on the outgoing response without excluding anonymous requests from the internal Shared page cache. |
| `start({ localeDomains })` | Maps languages to distinct HTTPS origins. `serve` uses the validated map instead of `publicOrigin`. The router receives `Locale` with an empty `Base`. |
| `bases`                                                                   | Locale segments (`['/de']`): a page under one is routed without it and reads it as `Base` |
| `RedirectRule`, `PathRule`, `HeaderRule`                                   | Redirects, rewrites and response headers by path, host and request headers |
| `openApi`, `openApiJson`, `openApiViewer`, `openApiOf`    | The OpenAPI 3.1 document with method summaries and public responses, as data, JSON or a script-free page |
| `OpenApiOptions`, `OpenApiDocument`                       | Title, version, path prefix and optional `errorResponse` selector; the document's type |
| `ControllerMethodEntry`                                   | The method, its Schemas and optional `summary` and `declaredErrors` metadata |
| `RpcWrap`, `Wrap`                                         | The type of an RPC File's `wrap` and of a `_defaults.ts` `wrap`           |
| `Controller`, `Gen`                                       | A class Controller and its method's return type                           |
| `ActionSet(options)`, `defineActionSet(options)`, `ActionSetOptions` | Extend `ActionSet` for shared methods. Use `yield*` for Services and `this.repository` for the optional primary Repository. Only declared actions run through `collection()`, `detail()` and `actions()`. Use `defineActionSet(options)` for Repository defaults. |
| `CollectionController(options)`, `DetailController(options)` | A class for collection or detail actions, with generator methods and Effect services declared in `dependencies`. |
| `statusOf(error)`                                         | The HTTP status an error or its class declares with `httpApiStatus` |
| `Request`, `Cookies`, `ResponseStatus`                    | The request, its cookies and the response status, as services            |
| `after(work)`, `After` | Runs After-work once the response is ready. A failure is logged, not returned or retried. A process exit can lose the work. |
| `clientAddress`                                           | The client's address: the last `X-Forwarded-For` entry                     |
| `BodyTooLarge`, `InvalidPathEncoding`, `MethodNotAllowed`, `UnsupportedMediaType` | A Controller's request failures, handled in `wrap` |
| `NetworkError`, `DecodeError` (`/client`)                 | How an RPC call fails in the browser                                      |
| `formPost(Service, method)` (`/client`)                   | A submit button's no-JavaScript fallback: posts the form to `/_sleek/form/<id>` |
| `start({ multipart })`, `MultipartMethod` | Registers a file field and request reader by Server Service method id. That method accepts multipart requests only. |
| `CheckedUpload`, `RequestUpload` | The checked file for this request, or `undefined` if the optional file was not selected. |
| `multipartPost(Service, method, data)`, `UploadRefusal` (`/client`) | Sends `FormData` with the generated method's result codecs. A file refusal identifies the field path and reason. |
| `start({ formFeedback })` | Sets the return `path`, success `next`, allowed `fields` and failure mapper `project` by Server Service method id. |
| `formFeedback(id)`, `FormFeedback`, `FormIssue` (`/client`) | Reads the method's feedback during the return render, or `undefined` if none is available. |


## Form fallback

Use URL-encoded fields unless the method is registered in `multipart`. Brackets nest fields (`user[email]`). Duplicate names and conflicting paths fail before the method runs. The input Schema decodes strings, so use a Schema that accepts strings for numeric fields. Without configuration, success uses a local `_next` and errors redirect back with `?error=<tag>`.

For configured methods, `path` and `next` are fixed local paths. `project` maps declared failures to field paths and reasons or a form-level reason. Unknown fields or reasons give a generic failure. A private 303 returns an opaque `?attempt=` id on failure. Only the matching GET with the proof cookie can consume the feedback. It expires after two minutes. Each `start` instance holds up to 1,024 attempts in memory. A restart, eviction or return to another instance can lose feedback.

### Multipart submissions

Register the same method in `multipart` and `formFeedback` for native submission. Spread `formPost` on the submit button and set `formenctype="multipart/form-data"`. After hydration, use `multipartPost` instead of the JSON client call. Let `fetch` set the boundary. An encoding mismatch or a multipart Form fallback without `formFeedback` returns 415.

Authenticate in the reader before parsing, as in [Conduit's Settings registration](../../apps/realworld/server.ts). The reader enforces file and body limits. The method's Schema checks the text fields. Read the file from `CheckedUpload`, not from a JSON field. The RPC returns 413 for either size limit and 422 for other file refusals. Access and quota errors use `NetworkError` with status 401, 403 or 429 and retry seconds when available. The native form returns private feedback instead of a JSON error for reader refusals.

## Language choice and Locale domains

Without a domain map, `bases` identifies the Locale segment. The app chooses when to negotiate. [Conduit's Middleware](../../apps/realworld/middleware.ts) marks Home responses private and varies them by `Cookie`, `Accept-Language` and `Sec-Fetch-Site`. Keep the choice out of shared HTML and Loader data. Use the routed address for the language and list Session cookies in `pageCache.sessions` to bypass sharing for signed-in visitors.

With `localeDomains`, configure at least two distinct HTTPS hostnames. Include every locale named by `bases`. Those segments now identify legacy GET and HEAD addresses: a 308 moves them to the mapped origin without the segment and preserves the query. The Node server checks the request authority before serving files or applying rules. Preserve `Host` at the proxy. Forwarded host headers cannot select another origin.

## Shared page delivery and replay

On a public GET miss, `start` sends the shell as soon as it is ready. It forwards each chunk as the reader requests it and collects the body in memory. A second visitor cannot read a partial copy and may start another render. Prerender and background refresh consume the stream themselves.

Freshness starts at completion. Only a complete public 200 with matching Loader data and no cookie writes qualifies. Cancellation, redirects, missing content, a failed Loader even after recovery, or a private render prevent publication. A hit replays the saved body, including head changes and hydration data, without repeating the original delays. With `pageVersions`, invalidation or a newer commit prevents an older stream from publishing.

Locale domains take precedence over `pageCache.origin`. Cache reads, writes and anonymous refresh use the configured origin, resolved locale, localized pathname and ordered query. Refresh receives no cookies or authorization. There is no path-only fallback. Unknown origins and Sessions bypass the store. `revalidatePath('/tag/travel')` targets the neutral path across hosts, languages and queries.

## Localized prerendering

`start` discovers `staticParams` once per run and prepares each distinct neutral path with fresh anonymous request services. In segment mode, the empty base means `en`. Other entries must match `bases` and their language names. An explicit origin must match `pageCache.origin` when set. With Locale domains, pass one configured HTTPS origin per run. A missing or unknown domain selects no paths.

`prerenderLocales` requires `pageVersions.read` and `commit` on custom stores. Preparation consumes the full stream and uses the same keys, freshness rules and invalidation checks as live requests. A competing write or invalidation can reject a commit even after rendering succeeds.

Use `prerenderReport` to distinguish `invalidated`, `render`, `non-200`, `cookie`, `incomplete` and `store` failures. A discovery error rejects the call. No router or no page cache returns an empty list.

## Counting article views

[Conduit's `recordView`](../../apps/realworld/server/articles-api.rpc.ts) schedules an increment with `after()`. A successful RPC response does not confirm a committed write. Independent calls and replays can each increment the same counter. Use a durable Job when the work must survive a restart.

## OpenAPI responses

The method's JSDoc description becomes a public summary in both JSON and HTML. Keep private notes in `@remarks`, which the summary excludes.

`errorResponse({ route, method })` selects a resolver by folder route and uppercase verb. Return `undefined` to keep the generic `default` response. For a selected method, the resolver maps each declared failure to a public status, description and body Schema that match Defaults. Unmapped failures are omitted. If none map, only success remains. Distinct bodies at the same status use `anyOf`.

See [Conduit's article mappings](../../apps/realworld/app/api/_openapi.ts) and [public response Schemas](../../apps/realworld/errors.ts).
