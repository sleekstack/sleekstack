# SleekStack

Full-stack TypeScript on [Effect](https://effect.website). Components, loaders, server methods and HTTP handlers are all Effects, so their services and errors are typed from the page down to the database, and `sleekstack check` reports what would fail before the app runs.

[`apps/realworld`](apps/realworld/README.md) is the reference app: the [RealWorld](https://github.com/realworld-apps/realworld) "Conduit" spec built end to end, over `node:sqlite`. The docs follow it file by file.

```sh
pnpm install
pnpm --filter realworld dev     # http://localhost:5173
pnpm --filter docs dev          # the docs site
```

## Packages

| Package                                              | What it is                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------- |
| [`@sleekstack/core`](packages/core/README.md)         | Atoms, `Result` and the `AtomStore`                                  |
| [`@sleekstack/ui`](packages/ui/README.md)             | Components as Effects, JSX, hooks, server rendering and hydration    |
| [`@sleekstack/router`](packages/router/README.md)     | File routes, loaders, `Link`, redirects                              |
| [`@sleekstack/model`](packages/model/README.md)       | Records in an Identity Map, and Drafts for forms                     |
| [`@sleekstack/query`](packages/query/README.md)       | TanStack Query with Effect query functions                           |
| [`@sleekstack/start`](packages/start/README.md)       | The server entry: RPC Files, Layer Files and Controllers             |
| [`@sleekstack/auth`](packages/auth/README.md)         | Password hashes, signed tokens, the session cookie, policies, one-time links             |
| [`@sleekstack/db`](packages/db/README.md)             | The SQL database on `@effect/sql`: `Db`, SQLite or Postgres, migrations, factories, seeders |
| [`@sleekstack/observability`](packages/observability/README.md) | Health checks and OpenTelemetry tracing; request logs are in `start` |
| [`@sleekstack/cache`](packages/cache/README.md) | `Cache` in memory or the database, TTL and tags; rate limits |
| [`@sleekstack/events`](packages/events/README.md) | Events as Schema classes, an in-process bus, listeners as Layer Files |
| [`@sleekstack/jobs`](packages/jobs/README.md) | A durable job queue in the database, a worker, retries, delays, unique jobs |
| [`@sleekstack/mail`](packages/mail/README.md) | `Mailer` with JSX bodies; SMTP, log (with previews) and memory transports |
| [`@sleekstack/notifications`](packages/notifications/README.md) | Notifications to an inbox in the database and by mail, read and unread |
| [`@sleekstack/storage`](packages/storage/README.md) | Files on disk, multipart uploads with size and type checks, signed URLs and served files |
| [`@sleekstack/realtime`](packages/realtime/README.md) | Channels, Server-Sent Events streams that follow them, and atoms that follow a stream in the browser |
| [`@sleekstack/pacer`](packages/pacer/README.md) | TanStack Pacer for components: `useDebouncer`, `useThrottler` |
| [`@sleekstack/virtual`](packages/virtual/README.md) | TanStack Virtual for components: `useWindowVirtualizer` |
| [`@sleekstack/table`](packages/table/README.md) | TanStack Table for components: `useTable` |
| [`@sleekstack/ranger`](packages/ranger/README.md) | TanStack Ranger for components: `useRanger` |
| [`@sleekstack/i18n`](packages/i18n/README.md) | Catalogs checked against a Schema, plurals, dates and numbers, `Accept-Language` negotiation |
| [`@sleekstack/runtime`](packages/runtime/README.md)   | The Effect runtime `start` runs on                                   |
| [`@sleekstack/ui-vite`](packages/ui-vite/README.md)   | The Vite plugins: file routes and the server modules                 |
| [`@sleekstack/testing`](packages/testing/README.md)   | `flush` for page tests                                               |
| [`@sleekstack/analyze`](packages/analyze/README.md)   | The static analyzer behind `sleekstack check`                        |
| [`sleekstack`](packages/cli/README.md)                | The CLI: `sleekstack check` and `sleekstack explain <CODE>`          |

## Documentation

[`apps/docs`](apps/docs/README.md) is the docs site: guides whose every code sample is a file of `apps/realworld`, and an API reference generated from TSDoc.

## License

[MPL-2.0](LICENSE)
