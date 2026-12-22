# SleekStack

Full-stack TypeScript on Effect. The terms below are the ones the code, the docs and `apps/realworld` use.

## Effect

**Tag**:
An Effect `Context.Tag` naming a service. SleekStack does not wrap it.
_Avoid_: Token, ServiceTag, key

**Layer**:
An Effect `Layer` that builds services. SleekStack does not wrap it.
_Avoid_: Provider, factory

## Pages

**App Directory**:
The `app` folder at the project root: each folder is a URL segment (`[param]`, `[...splat]`, `(group)` adds none), and a `_` file or folder is private. Its special files are `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx` and `global-error.tsx` (root only), `route.ts` (a Controller) and `_defaults.ts`.
_Avoid_: Routes folder, pages folder

**Page**:
A `page.tsx` in the App Directory: its default export renders the route at its folder's path, inside the `layout.tsx` files above it. Its route name is its folder, `/article/[slug]`.
_Avoid_: Route file, view

**Error page**:
An `error.tsx` in the App Directory: shown inside its folder's layout, with `{ error, retry }`, when a Page in its folder or below fails. A browser retry replaces the failed visit. `global-error.tsx` at the root catches the root layout too. A redirect or not-found is not an error.
_Avoid_: Error boundary (the component behind it, `ErrorBoundary`), crash page

**Loading page**:
A `loading.tsx` in the App Directory: shown inside its folder's layout while a Page below waits for data. Browser navigation uses the nearest Loading page and keeps shared layouts mounted.
_Avoid_: Spinner, skeleton route

**Streamed page**:
A page the server sends in parts: the layout shell first, with its Loading page in place, then each boundary as its Deferred loaders resolve. With `loading.tsx` above a Page, its own Loaders become Deferred loaders. Once the server sends a successful shell, the status stays 200 even if a boundary later fails.
_Avoid_: Progressive render, chunked page

**Deferred loader**:
A Page's own Loader when a `loading.tsx` is above it: the server does not wait for it before sending the shell. The browser still runs it before showing the page on navigation.
_Avoid_: Lazy loader, async loader

**Metadata**:
A layout's or Page's `metadata` export: its title, description, canonical URL and Open Graph tags, or an Effect or `function*` that reads them from Loaders. The initial head contains the tags ready in the shell. On a Streamed page, the swap script applies later changes with each boundary. A Page's tags override matching layout tags regardless of completion order. Late changes cannot alter the HTTP status.
_Avoid_: SEO tags, head config

**Middleware**:
The root `middleware.ts`: an Effect, or a `function*`, run on the server before HTTP routing. Optional `paths` match the routed pathname without its Locale segment or query. It answers the request, rewrites its path, or adds headers to the answer. Browser navigations never reach it, so Loaders still guard them.
_Avoid_: Interceptor, filter, hook

**Form fallback**:
`formPost(Service, method)` on a submit button posts named fields to a Server Service before scripts run. The method's input Schema checks the fields. By default, success redirects to a local `_next` and failure returns with `?error=<tag>`. A method configured for Form feedback uses fixed destinations instead. After hydration the form's `action` handles submission.
_Avoid_: Progressive enhancement layer, no-JS mode

**Form feedback**:
Field paths and reasons, or a form-level reason, available on one return to the configured Page. An opaque attempt id and a matching browser cookie identify the return. The URL contains no submitted values.

**Site file**:
A Controller at a name crawlers or browsers ask for: `sitemap.xml`, `robots.txt`, `manifest.webmanifest`, or a page's `opengraph-image.png`.
_Avoid_: Metadata route, special file

**Font subset**:
A supplied font file for part of a family's character set. `fonts()` writes its `unicodeRange` as CSS `unicode-range`. The browser selects files by character, not by Locale segment.

**Touch icon**:
A square PNG for a home screen shortcut. `touchIcons()` uses the app's renderer to make each requested size from a public SVG and adds `apple-touch-icon` links.

**Fallback face**:
The `@font-face` `fonts()` writes for each self-hosted family: an installed font scaled to the family's metrics, shown while the family loads so the text does not move.
_Avoid_: Font stack, system font

**Image size**:
A copy of a stored image at a supported width and format. Storage rounds `w` up to an `imageWidths` entry, capped at 1920 pixels, without enlarging the source. It keeps AVIF and WebP copies separately. Width alone requests WebP. Linked avatars use a separate reader that keeps no copies.
_Avoid_: Thumbnail, variant, rendition

**Linked avatar**:
A profile picture from an external URL. By default the browser loads it directly. With resizing enabled, Conduit looks up the URL by username and serves an Image size only from approved HTTPS origins. A failed request does not fall back to the external URL.

**After-work**:
An Effect handed to `after()` in a request: it runs once the response is ready, with the services it was called with, and its failure is only logged. Lost in a crash, unlike a job.
_Avoid_: Background task, waitUntil, deferred work

**Article view**:
One committed increment of an article's counter by database id. Conduit requests it when it shows the full article or an Intercepting route for it. The displayed count comes from the reading snapshot before that request. It does not measure unique readers.

**Article cover**:
An optional image above the article body. A replacement belongs to the author's Saved draft until publication. Only the current published image has a public `coverUrl`. Its `coverDimensions` describe the source after orientation.

**Saved draft**:
An author's private editor text and Article cover choice (`keep`, `replace` or `remove`). The target is the article's slug or `''` for a new article. Text saves preserve the choice. Publishing consumes the matching revision. A stale revision causes `DraftConflict`.
_Avoid_: Unpublished article, private article, autosave copy

**Saved draft preview**:
A private, read-only view of the author's last successfully saved title, Markdown body and tags. It excludes pending edits and the Article cover. Opening it does not publish the draft or count an Article view.

**Infinite feed**:
The Global Feed's list: no page links; the next page loads when the last article comes into view, and only the previews near the window are rendered.
_Avoid_: Endless scroll, lazy list, virtual list (for the feed itself)

**My articles**:
The table of the viewer's own articles on their settings page: sorted, filtered by title, rows selected and deleted together.
_Avoid_: Article manager, dashboard, admin list

**Published range**:
The days the Global Feed is narrowed to, picked with a two-handle slider over the last year; an end at the slider's edge is open.
_Avoid_: Date filter, time window

**Error overlay**:
Vite's development display for server render failures, browser errors and all distinct findings from the latest valid `sleekstack check --json` report. A clean report clears the check findings without clearing runtime errors.
_Avoid_: Red screen, error modal, crash page

**Standalone server**:
`dist/server/index.js` from `sleekstack build`: `server.ts` bundled with everything but the app's own dependencies, serving the client build and the pages inside its `index.html` with `serve` of `@sleekstack/start/node`.
_Avoid_: Production build, SSR bundle, output server

**Public variable**:
An environment variable named `PUBLIC_…` whose value is safe for readers. Vite writes its `import.meta.env` value into the build. At startup, the server can override a declared name listed in `SLEEK_RUNTIME_PUBLIC`. It validates the value and sends only selected overrides in the document. Unselected names keep their build values. Server-only variables cannot be selected or read by browser code.
_Avoid_: Client env, VITE_ variable, exposed secret

**Locale domain**:
A configured HTTPS origin that selects a language without a path prefix. The router supplies `Locale` and leaves `Base` empty. The host takes precedence over a saved Language choice and browser preferences. Each host has its own Session.

**Locale segment**:
The path prefix a language's pages sit under (`/de`): `start`'s `bases` and `startRouter`'s `base` route without it, and pages read it as the router's `Base`, which picks the `Translator` their catalogs give.
_Avoid_: Locale prefix, i18n route, language folder

**Catalog**:
A locale's messages by key, text with `{name}` variables or a plural; a translation is decoded against the source catalog's Schema when its module loads.
_Avoid_: Dictionary, translation file, resource bundle

**Language choice**:
In Locale segment mode, English (`en`) or German (`de`) selected in Conduit's footer. The browser keeps it in `conduit_lang`, separate from the Session. On direct entry to `/`, a valid choice takes precedence over `Accept-Language`, then English is the fallback. Other Page addresses determine their own language.
_Avoid_: Account language, Session locale

**Shared page**:
A Page that exports `revalidate` or `staticParams`. On a miss, `start` can stream the shell to a signed-out visitor while collecting the response. Only a complete public 200 with matching HTML, Metadata and Loader data is reusable. A hit replays the saved body, not the original timing. `start` separates copies by trusted origin, language, localized pathname and ordered query. They share a Cache tag for the path without its Locale segment or query. After a numeric `revalidate` interval, visitors wait for a new render by default. With `pageCache.stale`, they can read the previous copy for that many extra seconds while one refresh runs. `revalidatePath` drops the copy immediately. Requests with a Session never read or write it.
_Avoid_: ISR, static page, page cache entry

**Prerender**:
Prepare a Shared page before a visit. `staticParams` selects paths without a Locale segment. `pageCache.prerenderLocales` expands each path to the configured segments. With Locale domains, one run prepares only the requested origin. A successful result is a stored copy, not a static file.

**Snapshot**:
A fixed set of public Pages and their required local assets, released together by `sleekstack export` for one configured origin. Each document shows the signed-out view with final Metadata and inert Loader data. Unlike a Shared page, a Snapshot does not change when the app invalidates a path. To update it, publish a new directory.

**Slot**:
A `@name` folder beside `layout.tsx` supplies the layout's `name` prop. An active Intercepting route takes priority. Otherwise the Slot shows the first matching `page.tsx` for the routed pathname, then `default.tsx` if present, or nothing. A Slot does not add a public route.
_Avoid_: Parallel route, outlet

**Intercepting route**:
A `page.tsx` in a Slot under a `(.)`, `(..)` or `(...)` folder: on a navigation in the browser from a page under the Slot's layout, it renders in the Slot while the page shown stays. A request for its URL renders the route's own page.
_Avoid_: Modal route, overlay route

**Loader**:
`loader(key, schema, effect)`: a named Effect a Page or layout declares in `loaders`. The server runs it and sends its encoded result with the page; the browser runs it on navigation. Read with `useLoader`.
_Avoid_: Data fetcher, getServerSideProps

**Component**:
A function or generator (`function*`) that yields Effects and returns JSX. Its services and errors are in its type.
_Avoid_: Effect component, widget

**Atom**:
A piece of state defined once; its value lives in an AtomStore.
_Avoid_: Signal, observable

**AtomStore**:
Where atom state lives. The browser app has one, given to `startRouter`, so state lasts across pages. `Store` is its service Tag.
_Avoid_: Registry

**Result**:
The state of an action or Effect atom: initial, success or failure, with a `waiting` flag.
_Avoid_: AsyncData, status

## Records

**Module**:
A folder under `modules` (`identity`, `articles`, `comments`) with `domain`, `application`, `infrastructure`, `presentation` and `services` (server code) layers, reached only through its `index`; server code may also import its `services`, which is server-only: the build fails when the browser reaches it. `modules/shared` holds what they share.
_Avoid_: Feature, package

**Record Type**:
`defineRecord(type, { id, fields, ... })`: the Effect Schemas of one kind of value the browser reads and writes, its Draft spec, and one Record per `id` in the Identity Map. The browser and the server share it; it does not access `Db`. `writable` adds the write Schemas and the Draft spec; without it the type is read-only.
_Avoid_: Model (the server's table), Resource, entity store, cache

**Serializer**:
`defineSerializer(model, { fields, extra })`: a Model's fields as the browser reads them. Its `fields` inherit the listed fields' and Computed Fields' Schemas, then the `extra` fields the Model does not compute; a Record Type declares them. On the server, `serialize(row, extra)` turns a row into the Record Type's value, and `validate` and `validatePartial` decode a create or update body of the Model fields a body may set: never the auto-numbered key or a `readOnly` field.
_Avoid_: Mapper, DTO, Presenter

**Identity Map**:
The records of every Record Type in one AtomStore: every view of one entity reads one value.
_Avoid_: Normalized cache

**Superseded find**:
A pending `find(id)` whose slot in the Identity Map changed through `push` or `evict`, even if the slot was empty. A late success interrupts its callers instead of replacing the newer state.

**Acknowledged write**:
A write the server has confirmed. Conduit stamps each affected article slug in the Store so older loads cannot undo the write. A rename stamps both slugs together. A delete stamps only the slug that was removed.

**Record Adapter**:
The set of Effect operations an app supplies to a Record Type with `.withAdapter`, directly or as the service of a Tag. The Record Type exposes only the supplied operations, with `all` derived from `where`, and no `create` or `update` when it is read-only. With a Tag, the browser's Layer calls the RPC and the server's Layer File calls the services that use Models.
_Avoid_: Model Adapter, repository, fetcher

**Draft**:
`useDraft(spec, source)`: a form's values, one atom per field, validated and converted by `toDto()`.
_Avoid_: Form state, form model

## Server

**RPC File**:
`server/*.rpc.ts`, the only files in `server/`: each exported function or `function*` is a method the browser calls; the service is named after the file (`comments-api.rpc.ts` is `CommentsApi`). `wrap` runs around every method. The browser imports the Tag from `virtual:sleek/rpc`.
_Avoid_: Server function, server action, endpoint

**Layer File**:
`*.layer.ts`, in a module's `services/`: a Layer as its default export. The Layer Files are composed into the server's Layer by what they require.
_Avoid_: Provider file, module

**Db**:
The SQL database service of `@sleekstack/db` (`@effect/sql`'s `SqlClient`). It runs queries and Migrations on SQLite or Postgres.
_Avoid_: connection

**Model**:
`class X extends Model<X>()(table, fields)` from `@sleekstack/model`: one table's declaration for both Dialects, and the `Schema.Class` of its row. Its camelCase fields (`field.text()`, `field.foreignKey(model)`, ...) give each snake_case column, the row Schema the Serializers read, and the Kysely types the Repositories query by. Its methods are the class's own: a getter declared in `computed` is a **Computed Field** a Serializer may pick, and a generator method runs as an Effect. It loads no driver; `make:migration` writes DDL from its changes.
_Avoid_: Table, Schema file, entity, Record Type (the browser's)

**Field rule**:
A write check on one supplied Model field value, with a message for a rejected value. It does not change the read Schema or the database column.
_Avoid_: Database constraint, read check

**Rollback**:
Undoing the last applied Migration with its `down` export, which `make:migration` writes for each generated Migration (`sleekstack db:rollback`).
_Avoid_: Revert, down migration (as a noun for the file)

**Page**:
One slice of a list: at most `limit` rows after skipping `offset`, read from a query by `readPage` or `pageOf` of `@sleekstack/start`. A Collection Controller's default list always answers one, with the count of every match.
_Avoid_: Chunk, batch

**Admin**:
The pages `@sleekstack/admin` builds from chosen Repositories (lists, search, forms, bulk deletes), served only to accounts `allow` admits; anyone else gets the not-found page.
_Avoid_: Dashboard, back office

**Ordering**:
The fields a list is ordered by, from a query's `ordering` (`createdAt`, `-createdAt`), each one the Collection Controller declares in `ordering`; `readOrdering` of `@sleekstack/start` reads it.
_Avoid_: Sort (as the query parameter)

**Role**:
A name an account holds, such as `moderator`, stored with the account; `grants` of `@sleekstack/auth` declares what each role may do, and a Policy asks.
_Avoid_: Group, permission (a grant is what a role may do)

**Relation**:
How a Model's rows relate to another table's rows, declared on its Repository (`one`, `many`, `through`) and loaded onto rows with `load` or `with`, one query per relation.
_Avoid_: Association, join (a relation may load without one)

**Index**:
A named index of a Model's table, declared in the Model's `indexes` with its fields and directions, unique or not. `sleekstack make:migration` writes it, and adds one for each foreign key no other index or the primary key starts with.
_Avoid_: Key (for a non-unique index)

**Check**:
A named SQL expression over a Model's columns, declared in its `checks`, that the database enforces on every row. Unlike a field rule, it holds for every write, own queries included.
_Avoid_: Constraint (too broad), rule (a field rule checks app writes only)

**Repository**:
`class Xs extends Repository<Xs, Tables>()(X)` from `@sleekstack/model/server`: a Model's queries as a Service over `Db` (`yield* ArticleRepository`, provided by its Layer File), in a module's server-only `services`. Its default operations (`all`, `filter`, `get`, `count`, `create`, `createMany`, `upsert`, `increment`, `update`, `delete`) act on the Model's table, filter by equal values or conditions, and return Model instances; its own methods add the Kysely queries they cannot write, keeping SQL expressions and query-specific atomic changes on the server. Services map its rows to a Record Type and set authorization, business rules and the transaction scope across Repositories.
_Avoid_: Manager, query object, Server Model

**Migration**:
An Effect over `Db`, or a `function*` that yields them, under a `<id>_<name>` key (`0001_init`), run once per database, in id order. `sleekstack make:migration` writes one from the Models' changes since `models.json`, their snapshot, with a `down` that undoes it.
_Avoid_: Schema file

**Dialect**:
The SQL flavor of the app's database, SQLite (the default) or Postgres; `sql.onDialectOrElse` picks a statement where they differ.
_Avoid_: Driver, engine

**Factory**:
Builds records of one kind for tests and seeds from numbered defaults and overrides, through the app's own create.
_Avoid_: Fixture, builder

**Seeder**:
An Effect (or `function*`) that writes data, under a `<id>_<name>` key like a Migration, run once per database.
_Avoid_: Fixture, demo script

**Config module**:
The app's settings as Effect `Config` values in one module in `modules/shared/services` (`config.ts`), read by the Layer Files when they are built; secrets are `Config.redacted`.
_Avoid_: Env file, settings object, `process.env`

**Session**:
The session cookie of `@sleekstack/auth`'s `session(name)`: it holds the signed-in user's token, `HttpOnly`.
_Avoid_: Auth cookie, login state

**Request log**:
The `Info` line `start` logs as each request ends: method, path, status and duration. `LOG_LEVEL` sets the minimum level.
_Avoid_: Access log, middleware logger

**Health check**:
A named Effect that `health(checks)` runs for `/healthz`; a failure, defect or timeout answers 503.
_Avoid_: Liveness probe, ping

**Cache tag**:
A name given to cache entries when they are stored, so `invalidate(tag)` drops them together after a write.
_Avoid_: Cache group, cache key prefix

**Rate limit**:
At most `limit` hits on a key in a fixed window; past it `TooManyRequests`, answered 429 with `Retry-After`.
_Avoid_: Throttle, quota

**Cross-site write**:
A `POST`, `PUT`, `PATCH` or `DELETE` a browser sends from another site (`Sec-Fetch-Site` or `Origin`); `start` refuses it with 403 outside the CORS paths.
_Avoid_: CSRF token, XSRF

**Policy**:
Who may take which action on one kind of resource, a rule per action (`policy`); `authorize` fails with `Forbidden` when a rule says no. An Action Set lists Policy classes in `policies`. Each `ActionPolicy` can check the action with `authorize` or the loaded record with `authorizeRecord`, or both.
_Avoid_: Gate, permission, ability

**Event**:
A `Schema.TaggedClass` saying something happened (`UserRegistered`), published on the app's `Events` after the write commits.
_Avoid_: Signal, hook, message

**Listener**:
A Layer (`listen(Event, handler)`), usually a Layer File, whose handler runs on every published event of its class.
_Avoid_: Subscriber, observer, handler file

**Job**:
A `Schema.TaggedClass` queued with `dispatch` in the app's database and run later by a worker, retried when it fails.
_Avoid_: Task, background task

**Worker**:
The `jobsLayer` loop that takes one due Job at a time and runs its handler. It runs with the Standalone server by default or in a separate process (`dist/server/worker.js`) without HTTP. Web-only mode disables polling and Schedules but still allows dispatch.
_Avoid_: Consumer, runner

**Schedule**:
A cron expression and a job (`schedule`), a Layer File: the workers queue the job once per tick.
_Avoid_: Cron job, timer

**Mail**:
A message whose body is JSX, rendered on the server and sent by the app's `Mailer` (SMTP, log or memory).
_Avoid_: Email template, notification (that is a different thing)

**One-time link**:
A mailed link whose token (`signOneTime`) is bound to the subject's state, so the action it allows spends it: a password reset, an email confirmation.
_Avoid_: Magic link, nonce

**Notification**:
A line for one user (`notify`): it goes to their inbox in the database and, when given, by mail; read or unread.
_Avoid_: Alert, message, event (an event is what triggers it)

**Storage**:
The app's files by key, on disk under a root or in an S3 bucket, served at a public path or by signed URL only.
_Avoid_: Bucket (for the service itself), filesystem

**Upload**:
One file read from a `multipart/form-data` body. `maxSize` limits file bytes. `bodyLimit` also counts text and multipart framing. The reader checks the file signature, not the client-supplied type. A multipart Server Service receives text through its input Schema and the optional file through `CheckedUpload` for that request.
_Avoid_: Attachment, file field

**Channel**:
A named topic the server publishes realtime messages on, such as `notifications:42`; open streams that follow it receive them.
_Avoid_: Room, topic, socket

**Test app**:
The app's real services over fakes (memory mailer, queue without a worker, memory storage), built afresh for each test with the test clock.
_Avoid_: Mock app, test harness

**Make command**:
A `sleekstack make:*` command: writes one new file from a template where the app keeps that kind of file, never over an existing one.
_Avoid_: Scaffold, generator

**OpenAPI document**:
The OpenAPI 3.1 description of the Controllers. Each operation describes one method at one path. Its summary comes from the method's JSDoc description. Its input and success Schemas are the ones the Controller uses. For selected operations, the app maps declared failures to public responses instead of a generic `default`.
_Avoid_: Swagger file, API spec

**Controller**:
A `route.ts` in the App Directory: HTTP handlers at its folder's path, as exported `GET`/`POST`/... functions (or `function*`s) or a class extending `Controller(...)`, a Collection Controller or a Detail Controller.
_Avoid_: Route handler, API route

**Action Set**:
A group of actions for one collection and its records. Extend `ActionSet(options)` from `@sleekstack/start`. Methods read Services with `yield*`. An optional `repository` supplies `this.repository` without adding actions. REST uses `collection()` and `detail()`. An RPC File calls `actions()` without HTTP. Both paths use the same `policies` and `serializer`. For an object definition, `defineActionSet(options)` provides the same three entry points as properties.
_Avoid_: ViewSet, Resource controller, CRUD controller

**Collection Controller**:
A class Controller base for `list` and `create` on a collection. A route file extends an Action Set's `collection()` or `CollectionController(...)`. The class can declare its own action methods and read services listed in `dependencies` on `this`.
_Avoid_: Collection view, Generic view, Base controller

**Detail Controller**:
A class Controller base for `retrieve`, `update` and `destroy` on one record. A route file extends an Action Set's `detail()` or `DetailController(...)`. The class can declare its own action methods and read services listed in `dependencies` on `this`.
_Avoid_: Detail view, Generic view, Base controller

**Defaults**:
A `_defaults.ts` in the App Directory: its `wrap(next, request)` runs around every Controller in its folder and below. The server directory's `_defaults.ts` does the same for every RPC File's methods, outside each file's own `wrap`.
_Avoid_: Middleware

## Tooling

**Analyzer**:
`@sleekstack/analyze`, run as `sleekstack check`. Reads the app through the TypeScript checker without running it and reports each problem with a code from `ERROR_CODES`.
_Avoid_: Linter
