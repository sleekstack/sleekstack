# SleekStack

Full-stack TypeScript on [Effect](https://effect.website). Components, loaders, server methods and HTTP handlers are all Effects, so their services and errors are typed from the page down to the database, and `sleekstack check` reports what would fail before the app runs.

[`apps/realworld`](apps/realworld/README.md) is the reference app: the [RealWorld](https://github.com/realworld-apps/realworld) "Conduit" spec built on SQLite by default or Postgres. Its [Repositories](apps/docs/content/docs/database.mdx#repositories) run Kysely queries on both Dialects. Authors can [preview a Saved draft](apps/docs/content/docs/forms.mdx#preview-the-last-save) without publishing it.

SleekStack is in beta. Every package is published to npm under the `beta` tag, all on one version, so install them together: `pnpm add @sleekstack/start@beta @sleekstack/ui@beta` and `pnpm add -D sleekstack@beta @sleekstack/ui-vite@beta`. The packages need Node 22.13 or later, for its built-in SQLite. APIs can still change between beta versions; [upgrading](apps/docs/content/docs/upgrading.mdx) lists what an app must change.

To work on SleekStack itself:

```sh
pnpm install
pnpm --filter realworld dev     # http://localhost:5173
pnpm --filter docs dev          # the docs site
```

## Packages

| Package                                              | What it is                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------- |
| [`@sleekstack/core`](packages/core/README.md)         | Atoms, `Result` and the `AtomStore`                                  |
| [`@sleekstack/ui`](packages/ui/README.md)             | Components as Effects, JSX, hooks, hydration, responsive AVIF and WebP images, streamed head updates and render outcomes    |
| [`@sleekstack/router`](packages/router/README.md)     | File routes, Loaders, `Link`, Locale domains and segments, Loading pages, retry, streamed Metadata, path-matched Slots and `onPageShown` for article views                              |
| [`@sleekstack/record`](packages/record/README.md)     | Record Types with shared Effect Schemas and optional Serializer write checks, Serializers that project Model read fields and validate writes, Records in an Identity Map, shared `find` calls that respect `push` and `evict`, and Drafts for forms |
| [`@sleekstack/query`](packages/query/README.md)       | TanStack Query with Effect query functions                           |
| [`@sleekstack/start`](packages/start/README.md)       | RPC Files, Layer Files, multipart Form fallback, Form feedback, After-work, Controllers with OpenAPI summaries and error responses, class-based Action Sets shared by REST and RPC, Collection Controllers and Detail Controllers, path-scoped Middleware, conditional request rules, [runtime Public variables](apps/docs/content/docs/config.mdx#public-variables) and Shared pages with localized prerendering, streamed first delivery, complete replay and optional background refresh. Prepares signed-out Pages for export |
| [`@sleekstack/auth`](packages/auth/README.md)         | Password hashes, signed tokens, the session cookie, policies, one-time links             |
| [`@sleekstack/db`](packages/db/README.md)             | `Db` on `@effect/sql` for SQLite or Postgres, Migrations, factories and seeders |
| [`@sleekstack/model`](packages/model/README.md)       | Models with datetime, boolean and JSON fields, field rules for writes, indexes and checks, Repositories with conditions, ordering, counts, bulk writes, upserts, increments and relations, Kysely queries and field codecs for both Dialects, and Migrations from table and column changes |
| [`@sleekstack/observability`](packages/observability/README.md) | Health checks and OpenTelemetry tracing; request logs are in `start` |
| [`@sleekstack/cache`](packages/cache/README.md) | `Cache` in memory or the database, TTL, conditional writes for prerendered pages, Cache tags across languages, coordinated refresh, Snapshot publication checks and rate limits |
| [`@sleekstack/events`](packages/events/README.md) | Events as Schema classes, an in-process bus, listeners as Layer Files |
| [`@sleekstack/jobs`](packages/jobs/README.md) | A durable database queue, combined or separate Worker, Schedules, retries, delays and unique Jobs |
| [`@sleekstack/mail`](packages/mail/README.md) | `Mailer` with JSX bodies; SMTP, log (with previews) and memory transports |
| [`@sleekstack/notifications`](packages/notifications/README.md) | Notifications to an inbox in the database and by mail, read and unread |
| [`@sleekstack/storage`](packages/storage/README.md) | Files on disk, multipart Uploads with file and body limits, signed URLs, AVIF and WebP Image sizes for Article covers and optional resizing of Linked avatars from approved HTTPS origins |
| [`@sleekstack/realtime`](packages/realtime/README.md) | Server-Sent Events with process-local Channels or optional Postgres signals. The bell reads the saved inbox. |
| [`@sleekstack/pacer`](packages/pacer/README.md) | TanStack Pacer for components: `useDebouncer`, `useThrottler` |
| [`@sleekstack/virtual`](packages/virtual/README.md) | TanStack Virtual for components: `useWindowVirtualizer` |
| [`@sleekstack/table`](packages/table/README.md) | `useTable` binds TanStack Table to the UI. My articles uses Components and functions inside native table cells. |
| [`@sleekstack/ranger`](packages/ranger/README.md) | TanStack Ranger for components: `useRanger` |
| [`@sleekstack/i18n`](packages/i18n/README.md) | Catalogs checked against a Schema, plurals, dates, numbers, Locale domain selection, exact Language choices and `Accept-Language` negotiation, and the Locale segment switch and Middleware step (`/server`) |
| [`@sleekstack/runtime`](packages/runtime/README.md)   | The Effect runtime `start` runs on                                   |
| [`@sleekstack/ui-vite`](packages/ui-vite/README.md)   | File routes, server modules, complete check reports in the Error overlay, supplied Font subsets and generated Touch icons                 |
| [`@sleekstack/testing`](packages/testing/README.md)   | `flush` for page tests, and `browser` for a browser over the real app |
| [`@sleekstack/analyze`](packages/analyze/README.md)   | The static analyzer behind `sleekstack check`                        |
| [`@sleekstack/admin`](packages/admin/README.md) | Lists, search, forms and bulk deletes over chosen Models' Repositories, for permitted accounts only; anyone else gets the not-found page |
| [`sleekstack`](packages/cli/README.md)                | The CLI: `sleekstack check`, `sleekstack explain <CODE>`, `make:*` generators, `db:migrate`, `db:status` and `db:rollback`, `sleekstack prerender [origin]`, `sleekstack build` and [`sleekstack export`](apps/docs/content/docs/export.mdx) for read-only Snapshots |

## Deployment

After `sleekstack build`, [run the live app](apps/docs/content/docs/deploy.mdx) or [export a Snapshot](apps/docs/content/docs/export.mdx). If you run web and Worker separately, use the same persistent database for both.

| Role | Command |
| --- | --- |
| Web and Worker (default) | `node dist/server/index.js` |
| Web only | `SLEEK_JOBS_WORKER=false node dist/server/index.js` |
| Worker only | `node dist/server/worker.js` |
| Export files for a directory-index host | `sleekstack export --origin <origin> --out <new-directory> <path>...` |

Conduit defaults to one origin with German pages under `/de`. With [Locale domains](apps/realworld/README.md#locale-domains), each origin has separate Shared pages. [Prepare Home and tag pages](apps/realworld/README.md#shared-home-and-tag-pages) once per origin.

## Documentation

[`apps/docs`](apps/docs/README.md) is the docs site: guides whose every code sample is a file of `apps/realworld`, and an API reference generated from TSDoc.

## Releasing

A change to a published package adds a changeset: `pnpm changeset`. On `master`, the Release workflow opens a "Version Packages" pull request that bumps every package to the next `0.1.0-beta.N` and writes the changelogs. Merging it publishes them to npm under the `beta` tag, with provenance. `pnpm check:packages` checks first that each package's exports are published, built and load in plain Node. To leave beta, run `pnpm changeset pre exit` before the next version pull request.

## License

[MPL-2.0](LICENSE)
