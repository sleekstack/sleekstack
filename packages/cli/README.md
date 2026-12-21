# sleekstack (CLI)

```bash
sleekstack check [--project <tsconfig>] [--json]
sleekstack explain <CODE>
sleekstack make:<page|route|rpc|module|migration|job|mail|listener> ...
sleekstack db:migrate | db:status | db:rollback | db:seed | db:fresh [--seed] [--force]
sleekstack jobs:work | schedule:list | routes:list | prerender [origin]
sleekstack build
sleekstack export --origin <origin> --out <new-directory> <path>...
```

`sleekstack check` reads the app through the TypeScript checker, without running it, and reports a service nothing provides, an error nothing handles, a server file the browser imports, and malformed RPC Files, Layer Files and Controllers. Each error prints as `file:line CODE: message` with its fixes and a docs link; `--json` prints the same as JSON. Exit 0 is clean, 1 is errors, 2 is nothing to check or a crash.

`sleekstack explain <CODE>` prints a code's rule and fixes. Every code is on the [Errors](../../apps/docs/content/docs/errors.mdx) page. `typescript` is a peer dependency.

The `make:` commands write a new file from a template where the app keeps that kind of file, and never overwrite one. `db:*`, `jobs:work`, `schedule:list`, `routes:list` and `prerender` load the app through its own Vite config, so they build the Layer Files the server runs; only `jobs:work` starts the Worker in development. `sleekstack help` lists the arguments. A guide is at [`/docs/cli`](../../apps/docs/content/docs/cli.mdx).

## Prepare Shared pages

`sleekstack prerender [origin]` renders `staticParams` paths into the app's page cache. It does not write HTML files. Use the same persistent cache and Public variables as the web server.

| Configuration                | What one command prepares                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| No locale options            | Unprefixed paths only. An explicit origin must match `pageCache.origin` if configured.                                         |
| `pageCache.prerenderLocales` | Each distinct path for each configured Locale segment, including the empty segment if selected.                                |
| `localeDomains`              | Only the supplied mapped HTTPS origin, with unprefixed paths. Run once per host. A missing or unmapped origin selects nothing. |

The CLI prints stored paths and reports each failed path and reason on stderr. A failed target or discovery error returns exit code 1. Successful copies remain available. `nothing to prerender` means no targets, not a failed render. Older apps without `prerenderReport` supply only the list from `prerender`.

## Export a Snapshot

Run `sleekstack export` after `sleekstack build`. Use one configured origin and a new output directory. Supply concrete paths without queries. Unlike `prerender`, export renders fresh signed-out Pages and writes directory indexes and their local assets. It does not start a listener or Worker.

The command writes one JSON object to stdout. Its `results` array contains one result per input `path`, in order. Diagnostics go to stderr.

| `status`      | Fields and meaning                                                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `complete`    | `file` names the released document. `assets` lists its required local files, or `[]` if none are needed.                                      |
| `unsupported` | `reason` is `guarded`, `dynamic`, `unprepared`, `query` or `unknown`. No file is written for this path.                                       |
| `incomplete`  | `reason` is `render-failed`, `private`, `missing-asset`, `invalidated`, `batch-aborted` or `write-failed`. No file is reported for this path. |

Exit `0` means all paths are complete. Exit `1` means at least one omission. Check the report before serving a partial release. If a generation changed during export, the entire batch is rejected. Exit `2` means invalid arguments or a setup failure. See [Export public pages](../../apps/docs/content/docs/export.mdx).

## Built entries

`sleekstack build` writes `dist/client` and the web, Worker and export entries with shared chunks in `dist/server`. Keep both directories together with the app's production dependencies for live deployment or export. A file host needs only the released Snapshot. List native packages in `dependencies`.

| Command                                                               | Role                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `node dist/server/index.js`                                           | Standalone server with a Worker by default                                           |
| `SLEEK_JOBS_WORKER=false node dist/server/index.js`                   | Web only, with Job dispatch                                                          |
| `node dist/server/worker.js`                                          | Jobs and Schedules without HTTP or Vite                                              |
| `sleekstack export --origin <origin> --out <new-directory> <path>...` | Loads `dist/server/export.js` and checks that the client template matches the build. |

For separate processes, use the same persistent database and Public variable settings. Conduit checks these settings before web, Worker or CLI services start.

| Setting                 | Effect at startup                                                                                                                |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `SLEEK_RUNTIME_PUBLIC`  | Comma-separated names of declared Public variables to override. An empty or absent list keeps the build defaults.                |
| `PUBLIC_CONDUIT_URL`    | Overrides Conduit's build origin when selected. In domain mode this is the English HTTPS origin.                                 |
| `PUBLIC_CONDUIT_DE_URL` | A configured German HTTPS origin enables Locale domains. The English and German hostnames must differ.                           |
| `SLEEK_PUBLIC_ORIGIN`   | Single-origin deployments only. The pin must match Conduit's effective origin. A nonempty pin with Locale domains stops startup. |

To override both origins at startup, set `SLEEK_RUNTIME_PUBLIC=PUBLIC_CONDUIT_URL,PUBLIC_CONDUIT_DE_URL` and supply both values. Clear any Docker or proxy pin. The built web entry passes the app's map to `serve`. Preserve the original `Host`, including any nondefault port. Forwarded host headers do not select a domain. See [Conduit's Locale domains](../../apps/realworld/README.md#locale-domains).

See [Deploy](../../apps/docs/content/docs/deploy.mdx).
