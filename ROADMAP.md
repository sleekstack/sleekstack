# Roadmap

The goal: what Next.js gives the front end, what Nest, Laravel and Rails give the back end, and the TanStack libraries, all in SleekStack, on Effect.

## Rules every item follows

- **One way per job.** A feature that duplicates a SleekStack package is not added. From TanStack only Table, Virtual, Pacer and Ranger come in; our router, Drafts, atoms, model and `start` stay.
- **Realworld uses it.** Every item ships with a real use in `apps/realworld`, and its docs page includes that code.
- **No infrastructure by default.** Defaults run on Node and the app's SQLite database. Redis, S3 or Postgres are drivers an app opts into later.
- **Done means:**
  - A package, or an addition to one, with tests.
  - The realworld use, with its tests.
  - A docs page, the README tables, the API reference, and a `CONTEXT.md` term where there is a new word.
  - Architecture-test rules for any new import boundary.
  - Analyzer and Vite plugin support for any new file kind, with an `ERROR_CODES` entry per new diagnostic.

Sizes are relative: **S** about a session, **M** a few, **L** a week or more of sessions.

## Phase 1: back-end batteries

Cache comes before rate limiting. Jobs and Scheduling use the same database cleanup job before Mail adds the welcome email and weekly digest. Password reset comes after Mail.

| #    | Item                             | Package                               | What it is                                                                                                                                                                                         | Realworld use                                                                                        | Needs     | Size |
| ---- | -------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------- | ---- |
| 1.1  | Auth: passwords, tokens, session | `@sleekstack/auth`                    | Done: scrypt hashes, signed tokens, `AuthSecret` from the environment, the session cookie                                                                                                          | Register, login, the session cookie                                                                  | —         | done |
| 1.2  | Config                           | `start` + docs                        | Done: Effect `Config` read when Layers are built; `serverServices()` loads the mode's `.env` files in dev; `authSecret(config)`; secrets as `Redacted`                                             | `CONDUIT_DB`, `CONDUIT_SECRET` and later the mail settings in one config module, plus `.env.example` | —         | done |
| 1.3  | Logging, health, tracing         | `start` + `@sleekstack/observability` | Done: request logs and spans in `start`, `LOG_LEVEL`; `health(checks)`; `tracing({ serviceName })` over OTLP/HTTP, opt-in by `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | Logged requests, a health route that checks the database                                             | 1.2       | done |
| 1.4  | Cache                            | `@sleekstack/cache`                   | Done: `Cache` over `memoryCache` or `databaseCache`, TTL, tags and `invalidate`, `cached({ key, ttl, schema, tags })` | The tag list cached, dropped when an article is written                                              | db        | done |
| 1.5  | Rate limiting                    | `@sleekstack/cache`                   | Done: `rateLimit({ key, limit, window })` on the cache store, `TooManyRequests` (429, `Retry-After`), `clientAddress` in `start`; package errors cross RPC | Login and register limited per IP and email                                                          | 1.4       | done |
| 1.6  | Security                         | `start`                               | Done: security headers and a production CSP (`contentSecurityPolicy`, `defaultContentSecurityPolicy`), cross-site writes refused by `Sec-Fetch-Site`/`Origin`, `cors` per path prefix, `bodyLimit` | CORS on `/api` for RealWorld clients; headers and CSRF on every page and RPC call                    | —         | done |
| 1.7  | Authorization: policies          | `@sleekstack/auth`                    | Done: `policy<Viewer, Resource>()(rules)`, `can`, `authorize` failing with `Forbidden`; article and comment ownership as policies | Article and comment ownership checks move into policies                                              | 1.1       | done |
| 1.8  | Events                           | `@sleekstack/events`                  | Done: events as `Schema.TaggedClass`, `eventsLayer` (in-process), `publish`, `listen(Event, handler)` as a Layer File; `UserRegistered`, `ArticlePublished`, `UserFollowed` with an audit-log listener; queued listeners come with 1.9 | `UserRegistered`, `ArticlePublished`, `UserFollowed`                                                 | —         | done |
| 1.9  | Jobs and queues                  | `@sleekstack/jobs`                    | Done: `jobsLayer` (queue in `sleek_jobs`, worker in the runtime), jobs as `Schema.TaggedClass`, `dispatch({ delay, unique })`, `handle(Job, handler, { attempts, backoff })`, `sleek_failed_jobs`, `runPending`; `PruneTags` queued on delete and retag | A queued cleanup removes unused tags and keeps tags that articles still use                          | db, 1.8   | done |
| 1.10 | Scheduling                       | `@sleekstack/jobs`                    | Done: `schedule(expression, job, { tz })` on Effect's `Cron`, a Layer File; one queue per tick across workers (`sleek_schedule_ticks`); nightly `PruneTags` | Queue the tag cleanup once per nightly tick, even when two workers are running                       | 1.9       | done |
| 1.11 | Mail                             | `@sleekstack/mail`                    | Done: `Mailer` with JSX bodies rendered by `@sleekstack/ui`, `smtpMailer`, `logMailer` with HTML previews, `memoryMailer`/`SentMail`; queued welcome mail and weekly digest | Queue a welcome email on registration and a weekly digest of followed authors                        | 1.9, 1.10 | done |
| 1.12 | Auth: reset and verification     | `@sleekstack/auth`                    | Done: `signOneTime`/`verifyOneTime` bound to the subject's state (expiring, spent by the action); password reset and email confirmation mailed by jobs; forgot, reset and confirm pages | "Forgot password" and "verify your email" pages                                                      | 1.11      | done |
| 1.13 | Notifications                    | `@sleekstack/notifications`           | Done: `notify(recipient, notice, { mail })` to an inbox (`sleek_notifications`) and by mail, `inbox`/`unread`/`markAllRead`; follow and comment notifications from queued listeners; the bell and inbox page (realtime comes with 1.15) | "X followed you", "new comment on your article", with a bell in the header                           | 1.8, 1.11 | done |
| 1.14 | Storage and uploads              | `@sleekstack/storage`                 | Done: `@sleekstack/storage`: `Storage` with `diskStorage` (put, get, delete, url, `signedUrl`, `serve`), `readUpload` (size limit while reading, type read from the bytes). Realworld: profile picture upload in settings, served from `/uploads/`. Not done: RPC multipart (uploads go to a Controller), article cover images | Avatar upload in settings, article cover images                                                      | 1.6       | done |
| 1.15 | Realtime                         | `@sleekstack/realtime`                | Done: `@sleekstack/realtime`: `Realtime` channels (`memoryRealtime`, one process), `publish`, `sse(channel)` answers, `follow(url, schema)` Stream for an atom; both Node dev adapters forward chunks. Notifications publish the unread count. Realworld: the bell updates live over `/live/notifications`. Not done: WebSockets, a shared broker for several processes | The browser receives a live comment or bell update over HTTP while the stream is still open          | 1.8, 1.13 | done |
| 1.16 | Factories and seeders            | `@sleekstack/db`                      | Done: `factory({ schema, defaults, create })` (`make`, `create`, `createMany`) and `seed(seeders)` (once per database, in a transaction, `sleek_seeds`) in `@sleekstack/db`. Realworld: user and article factories over `register` and `Articles.create`, the `0001_demo` seed (run with `sleekstack db:seed`, 1.18), articles tests build users from the factory | A demo-data seed; tests build users and articles from factories                                      | db        | done |
| 1.17 | Testing tools                    | `@sleekstack/testing`                 | Done: `testRunner(layer)` in `@sleekstack/testing` (fresh build per run, frozen test clock); fakes with assertions in their packages: `memoryMailer`/`SentMail`, `queued(Job)`, `memoryStorage`, `memoryRealtime`. Realworld: `test/support.ts` (the test app, `run`, `actingAs`); the identity, comments, articles and mail tests run on it | Realworld's tests move onto them                                                                     | 1.9–1.14  | done |
| 1.18 | CLI                              | `sleekstack`                          | Done: `sleekstack` `make:page|route|rpc|module|migration|job|mail|listener` (templates, never overwrite) and `db:migrate|seed|fresh`, `jobs:work`, `schedule:list`, `routes:list` (the app loaded through its Vite config); `SLEEK_JOBS_WORKER`, `Jobs.schedules`, `migrationsFrom`, `dropAllTables`. Realworld: migrations made with `make:migration` (one file each), `server.ts` exports `seeders` for `db:seed`, a CLI test | Used to create the phase's own files                                                                 | 1.9, 1.16 | done |
| 1.19 | OpenAPI                          | `analyze` + `start`                   | Done: `openApi(options)` in `@sleekstack/start`: the OpenAPI 3.1 document from the Controllers' build-time Schemas (path, query, body, 200 answer, named Schemas as components), `openApiJson` and `openApiViewer` (a server-rendered page, no script). Realworld: `/api/openapi.json` and `/api/docs`. Not done: JSDoc summaries and per-error responses | The REST API documents itself                                                                        | —         | done |
| 1.20 | Postgres                         | `@sleekstack/db`                      | Done: `postgres({ url, migrations })` over `@effect/sql-pg@0.52.1` and `database({ url })` (Postgres for `postgres://`, else SQLite, the default), `idColumn`, `isPostgres`, `dropAllTables` for both. Ported: the jobs and notifications tables, realworld's first migration (`citext`, identity keys), `INSERT OR IGNORE`, `json_group_array`, counts and flags, the slug retry as a savepoint. CI runs the same article test on SQLite and a Postgres service | In CI, create and read a tagged article with the same test on SQLite and Postgres                    | db, 1.2   | done |

## Phase 2: Next.js features

| #    | Item                             | What it is                                                                                                                     | Realworld use                                                                 | Size |
| ---- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ---- |
| 2.1  | `loading` and `error` files      | `loading.tsx` while a segment's loaders run; `error.tsx` around a segment's failures, with retry; a root `global-error.tsx`    | Skeletons on the feed; an error page for a failed article load                | M    |
| 2.2  | Streaming rendering              | Reuse the streaming adapter from 1.15. Send the layout shell first, then each `Suspense` boundary as its Loader resolves.      | The browser receives the home page shell before the feed Loader finishes      | L    |
| 2.3  | Metadata                         | `export const metadata` and `metadata(loaders)` for title, description, canonical and Open Graph tags, merged down the layouts | Article titles and descriptions; Open Graph tags on article pages             | M    |
| 2.4  | Middleware                       | A root `middleware.ts` that runs before HTTP routing: redirect, rewrite, set headers, read the Session                         | Guard direct requests; keep the `signedIn` Loader for browser navigation      | M    |
| 2.5  | Redirects, rewrites and headers  | Static rules in the app config, applied before middleware                                                                      | Old article URLs redirect to new ones                                         | S    |
| 2.6  | More route forms                 | Optional catch-all `[[...slug]]`, parallel routes (`@slot`), intercepting routes (`(.)`, `(..)`)                               | An article opened from the feed shows as a modal, and the full page on reload | L    |
| 2.7  | Static and incremental rendering | `staticParams` at build; `revalidate` (seconds), `revalidatePath` and `revalidateTag` on the cache from 1.4                    | Anonymous only: prerender tag pages; revalidate the home page every 60 s      | L    |
| 2.8  | Forms without JavaScript         | `<form action={rpcMethod}>` that posts and redirects without JavaScript, and is enhanced when it loads                         | Login, register, comment and follow work with JavaScript off                  | M    |
| 2.9  | Images                           | `<Image>` with width, height, lazy loading and `srcset`; a resizing endpoint with a cache                                      | Avatars and cover images                                                      | M    |
| 2.10 | Fonts and scripts                | Self-hosted fonts with preload and fallback metrics; a `<Script>` that loads third-party scripts after the page                | Conduit's Google fonts self-hosted                                            | S    |
| 2.11 | Site files                       | `sitemap.ts`, `robots.ts`, `manifest.ts`, icons, `opengraph-image.tsx` (reusing the docs site's OG image renderer)             | A sitemap of articles; an OG image per article                                | M    |
| 2.12 | Internationalization             | Locale segments or domains, message catalogs checked against `Schema`, date, number and plural formatting, locale detection    | English and one more language                                                 | L    |
| 2.13 | Public and server variables      | `PUBLIC_` variables exposed to the browser and everything else server-only, enforced by the build                              | The app's public base URL                                                     | S    |
| 2.14 | Response helpers                 | Streaming Controller responses over the 1.15 adapter, `after()` for work after the response (backed by jobs), draft mode       | View counts recorded after the response                                       | M    |
| 2.15 | Build and deploy                 | `sleekstack build` to a standalone Node server, a Docker image, static export of a fully prerendered app; host adapters later  | Realworld ships as a Docker image                                             | L    |
| 2.16 | Dev error overlay                | Analyzer diagnostics and runtime errors in the browser with file and line                                                      | —                                                                             | M    |

For 2.4, keep the [realworld auth tests](apps/realworld/test/auth.test.ts) for the `(guarded)` pages. A direct request and browser navigation to `/settings` must both send a signed-out visitor to `/login` and let a signed-in viewer through.

For 2.7, share only anonymous HTML and its encoded Loader data. A request with a Session must neither read nor write the shared page cache; return `Cache-Control: private, no-store` for that request. Revalidate without a Session. Test `/` and a tag page before and after revalidation. Use two accounts with different favorites and a signed-out visitor. The header, `viewer` data and `favorited` flags must match the visitor each time.

## Phase 3: TanStack libraries

Each is the library's framework-agnostic core bound to `@sleekstack/ui`, the way `@sleekstack/query` binds Query.

| #   | Item    | Package               | Realworld use                                                        | Size |
| --- | ------- | --------------------- | -------------------------------------------------------------------- | ---- |
| 3.1 | Pacer   | `@sleekstack/pacer`   | Debounced tag search; throttled saves to the author's private Draft  | S    |
| 3.2 | Virtual | `@sleekstack/virtual` | An infinite, virtualized global feed                                 | M    |
| 3.3 | Table   | `@sleekstack/table`   | "My articles" in settings: sort, filter and select rows, bulk delete | M    |
| 3.4 | Ranger  | `@sleekstack/ranger`  | A published-date range filter on the global feed                     | S    |

For 3.1, store the Draft by author and editor target (new article or article slug). In the editor, only an explicit **Publish Article** action calls `ArticlesApi.create` or `ArticlesApi.update`. Test that a reload restores the author's text and that another viewer cannot read the Draft. Autosave must neither create a public article nor change a published one.

## Phase 4: hardening

| #   | Item              | What it is                                                                                    |
| --- | ----------------- | --------------------------------------------------------------------------------------------- |
| 4.1 | Effect upgrade    | Effect 3.22, then Effect 4 with `effect/sql` and a matching 4.x `@effect/sql-pg` driver       |
| 4.2 | Security review   | Of auth, sessions, CSRF, uploads and the RPC boundary; a dependency audit in CI               |
| 4.3 | Performance       | Rendering and request benchmarks, bundle size limits checked in CI                            |
| 4.4 | Docs completeness | Every package and every file convention on a guide page; an upgrade guide per breaking change |

## Decisions still needed

Each is asked when its item starts.

| For  | Question                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------- |
| 1.11 | SMTP through `nodemailer` (a dependency), or our own minimal SMTP client?                               |
| 1.12 | Social login (OAuth / OpenID Connect, for example GitHub) in phase 1, or later?                         |
| 1.14 | S3-compatible storage driver in phase 1, or disk only?                                                  |
| 1.15 | Server-Sent Events only, or WebSockets too?                                                             |
| 2.9  | Image resizing through `sharp` (a native dependency), or no resizing and only `srcset` of stored sizes? |
| 2.15 | Which hosts get adapters after Node and Docker?                                                         |
| 3.x  | Newer TanStack libraries (for example TanStack AI) are checked for overlap when phase 3 starts.         |
| 4.1  | When should the migration to Effect 4 ship? The SQLite and Postgres tests from 1.20 must still pass.    |

## Out of scope unless asked

An admin panel generator (Nova, ActiveAdmin), multi-tenancy, an edge runtime (`node:sqlite` needs Node), and GraphQL.
