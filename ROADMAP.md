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
| 1.2  | Config                           | `start` + docs                        | Effect `Config` as the one way to read settings; `.env` files loaded in dev and tests; an `AppConfig` Layer pattern; secrets as `Redacted`                                                         | `CONDUIT_DB`, `CONDUIT_SECRET` and later the mail settings in one config module, plus `.env.example` | —         | S    |
| 1.3  | Logging, health, tracing         | `start` + `@sleekstack/observability` | Request logs on Effect's `Logger`, log levels from config, `/healthz`, OpenTelemetry tracing as an opt-in Layer                                                                                    | Logged requests, a health route that checks the database                                             | 1.2       | M    |
| 1.4  | Cache                            | `@sleekstack/cache`                   | A `Cache` service with memory and database stores, TTL, tags with invalidation by tag, and `cached(key, ttl, effect)`                                                                              | The tag list cached, dropped when an article is written                                              | db        | M    |
| 1.5  | Rate limiting                    | `@sleekstack/cache`                   | `rateLimit({ key, limit, window })` on the cache store; `TooManyRequests` answered as 429 with `Retry-After`                                                                                       | Login and register limited per IP and email                                                          | 1.4       | S    |
| 1.6  | Security                         | `start`                               | CORS, security headers (CSP, HSTS, frame and referrer rules), CSRF protection for RPC and form posts, request body size limits                                                                     | CORS on `/api` for RealWorld clients; headers and CSRF on every page and RPC call                    | —         | M    |
| 1.7  | Authorization: policies          | `@sleekstack/auth`                    | `policy` and `authorize(viewer, action, resource)`, failing with a `Forbidden` the app maps                                                                                                        | Article and comment ownership checks move into policies                                              | 1.1       | S    |
| 1.8  | Events                           | `@sleekstack/events`                  | Events declared with `Schema`, a typed in-process bus, listeners provided by Layer Files, queued listeners once 1.9 exists                                                                         | `UserRegistered`, `ArticlePublished`, `UserFollowed`                                                 | —         | M    |
| 1.9  | Jobs and queues                  | `@sleekstack/jobs`                    | Jobs declared with `Schema`, a durable queue in the database, a worker started with the server, retries with backoff, delays, unique jobs, a failed-jobs table, `dispatch(job)`                    | A queued cleanup removes unused tags and keeps tags that articles still use                          | db, 1.8   | L    |
| 1.10 | Scheduling                       | `@sleekstack/jobs`                    | `schedule(cron, job)` on Effect's `Cron`, run by the worker with one runner per tick                                                                                                               | Queue the tag cleanup once per nightly tick, even when two workers are running                       | 1.9       | S    |
| 1.11 | Mail                             | `@sleekstack/mail`                    | A `Mailer` service; messages as JSX rendered by `@sleekstack/ui` on the server; SMTP, log and memory transports; mail previews on the dev server                                                   | Queue a welcome email on registration and a weekly digest of followed authors                        | 1.9, 1.10 | M    |
| 1.12 | Auth: reset and verification     | `@sleekstack/auth`                    | One-time signed links (expiring, single use), password reset, email verification                                                                                                                   | "Forgot password" and "verify your email" pages                                                      | 1.11      | M    |
| 1.13 | Notifications                    | `@sleekstack/notifications`           | One notification sent to several channels: mail, database (an inbox), realtime once 1.15 exists; read and unread                                                                                   | "X followed you", "new comment on your article", with a bell in the header                           | 1.8, 1.11 | M    |
| 1.14 | Storage and uploads              | `@sleekstack/storage`                 | A `Storage` service with a disk driver; multipart uploads in Controllers and RPC (size and type checks); signed URLs; public files served                                                          | Avatar upload in settings, article cover images                                                      | 1.6       | L    |
| 1.15 | Realtime                         | `@sleekstack/realtime`                | First forward response chunks in the Node adapter. Then add Server-Sent Events: broadcast to channels and follow a channel with an atom. WebSockets later if needed.                               | The browser receives a live comment or bell update over HTTP while the stream is still open          | 1.8, 1.13 | L    |
| 1.16 | Factories and seeders            | `@sleekstack/db`                      | `factory(schema, defaults)` for tests and seeds; seeders keyed like migrations                                                                                                                     | A demo-data seed; tests build users and articles from factories                                      | db        | M    |
| 1.17 | Testing tools                    | `@sleekstack/testing`                 | A test app with a fresh database per test, `actingAs(user)`, fake mailer, queue and storage with assertions, frozen time                                                                           | Realworld's tests move onto them                                                                     | 1.9–1.14  | M    |
| 1.18 | CLI                              | `sleekstack`                          | `make:page`, `make:route`, `make:rpc`, `make:module`, `make:migration`, `make:job`, `make:mail`, `make:listener`; `db:migrate`, `db:seed`, `db:fresh`; `jobs:work`; `schedule:list`; `routes:list` | Used to create the phase's own files                                                                 | 1.9, 1.16 | L    |
| 1.19 | OpenAPI                          | `analyze` + `start`                   | An OpenAPI 3.1 document generated from the Controllers' Schemas at build, served at `/api/openapi.json` with a docs viewer                                                                         | The REST API documents itself                                                                        | —         | M    |
| 1.20 | Postgres                         | `@sleekstack/db`                      | Keep SQLite as the default. Select `@effect/sql-pg@0.52.1` by config for Effect 3 and `@effect/sql` 0.51. Port the Migrations and app queries that use SQLite-only SQL.                            | In CI, create and read a tagged article with the same test on SQLite and Postgres                    | db, 1.2   | M    |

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
