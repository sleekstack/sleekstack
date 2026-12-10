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
The `app` folder at the project root, laid out as a Next.js app directory: each folder is a URL segment (`[param]`, `[...splat]`, `(group)` adds none), and a `_` file or folder is private. Its special files are `page.tsx`, `layout.tsx`, `not-found.tsx` (root only), `route.ts` (a Controller) and `_defaults.ts`.
_Avoid_: Routes folder, pages folder

**Page**:
A `page.tsx` in the App Directory: its default export renders the route at its folder's path, inside the `layout.tsx` files above it. Its route name is its folder, `/article/[slug]`.
_Avoid_: Route file, view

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

## Models

**Module**:
A folder under `modules` (`identity`, `articles`, `comments`) with `domain`, `application`, `infrastructure`, `presentation` and `services` (server code) layers, reached only through its `index`; server code may also import its `services`, which is server-only: the build fails when the browser reaches it. `modules/shared` holds what they share.
_Avoid_: Feature, package

**Record Type**:
`defineRecord(type, { fields, adapter })`: one record per id in the Identity Map, read as `atom(id)`, filled by `push` or `find`, emptied by `evict`.
_Avoid_: Entity store, cache

**Identity Map**:
The records of every Record Type in one AtomStore: every view of one entity reads one value.
_Avoid_: Normalized cache

**Record Adapter**:
The service Tag a Record Type reads through (`find(id)`); `layers.ts` provides it.
_Avoid_: Repository, fetcher

**Draft**:
`useDraft(spec, source)`: a form's values, one atom per field, validated and converted by `toDto()`.
_Avoid_: Form state, form model

## Server

**RPC File**:
`server/*.rpc.ts`, the only files in `server/`: each exported function is a method the browser calls; the service is named after the file (`comments-api.rpc.ts` is `CommentsApi`). `wrap` runs around every method. The browser imports the Tag from `virtual:sleek/rpc`.
_Avoid_: Server function, server action, endpoint

**Layer File**:
`*.layer.ts`, in a module's `services/`: a Layer as its default export. The Layer Files are composed into the server's Layer by what they require.
_Avoid_: Provider file, module

**Db**:
The SQL database service of `@sleekstack/db` (`@effect/sql`'s `SqlClient`). `sqlite(options)` provides it over `node:sqlite` and runs the app's Migrations.
_Avoid_: Repository, connection

**Migration**:
An Effect over `Db` under a `<id>_<name>` key (`0001_init`), run once per database, in id order.
_Avoid_: Schema file

**Dialect**:
The SQL flavor of the app's database, SQLite (the default) or Postgres; `sql.onDialectOrElse` picks a statement where they differ.
_Avoid_: Driver, engine

**Factory**:
Builds records of one kind for tests and seeds from numbered defaults and overrides, through the app's own create.
_Avoid_: Fixture, builder

**Seeder**:
An Effect that writes data, under a `<id>_<name>` key like a Migration, run once per database.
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
Who may take which action on one kind of resource, a rule per action (`policy`); `authorize` fails with `Forbidden` when a rule says no.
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
The loop `jobsLayer` runs in a server process: it takes one due job at a time and runs its handler.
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
The app's files by key, on disk under a root, served at a public path or by signed URL only.
_Avoid_: Bucket, filesystem

**Upload**:
A file read from a `multipart/form-data` body, its size capped while reading and its type read from its bytes.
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
The OpenAPI 3.1 description of the Controllers, made from the same Schemas that decode their input and encode their answers.
_Avoid_: Swagger file, API spec

**Controller**:
A `route.ts` in the App Directory: HTTP handlers at its folder's path, as exported `GET`/`POST`/... functions or a class extending `Controller(...)`.
_Avoid_: Route handler, API route

**Defaults**:
A `_defaults.ts` in the App Directory: its `wrap(next, request)` runs around every Controller in its folder and below.
_Avoid_: Middleware

## Tooling

**Analyzer**:
`@sleekstack/analyze`, run as `sleekstack check`. Reads the app through the TypeScript checker without running it and reports each problem with a code from `ERROR_CODES`.
_Avoid_: Linter
