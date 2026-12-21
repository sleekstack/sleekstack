# 023 operator contract

Proposed production commands from the built app directory:

| Command                                             | HTTP | Dispatch | Poll and Schedule                        |
| --------------------------------------------------- | ---- | -------- | ---------------------------------------- |
| `node dist/server/index.js` with flag unset or true | yes  | yes      | yes, after app initialization            |
| `SLEEK_JOBS_WORKER=false node dist/server/index.js` | yes  | yes      | no                                       |
| `node dist/server/worker.js`                        | no   | yes      | yes, immediately after Layer acquisition |

- `sleekstack build` emits both named entries in one SSR build. Deploy the whole output and production dependencies. No app `worker.ts`, Vite runtime or second HTTP port. `sleekstack jobs:work` remains the development command.
- Both processes use the same release, persistent `CONDUIT_DB`, `CONDUIT_SECRET`, `PUBLIC_CONDUIT_URL` and Mail settings. Use a shared local file on one host or a shared Postgres database. Never `:memory:` for split operation. Keep secrets server-only. Start web and check `/healthz` before starting Workers on a fresh Db.
- The dedicated entry sets `SLEEK_JOBS_WORKER=true` before loading the discovered Layer even if inherited false. Explicit `jobsLayer({ worker: false })` still overrides Config. Conduit uses no override. Do not silently create a second Jobs Layer.
- Use `ManagedRuntime.make` on the discovered Layer. Await `context()` before reporting readiness. Retain a referenced Node handle while waiting. On SIGINT or SIGTERM, clear the handle and signal listeners, await disposal once and exit cleanly. Initialization failure releases acquired resources, reports a sanitized error and exits nonzero. No HTTP health check for this role. Override the image check with `--no-healthcheck` when using the Worker command.
- Stop between Jobs for the restart guarantee. Do not promise exactly-once SMTP delivery. No role switch changes handler attempts, tick naming or payload format. Feature 024 is optional and separately configured; memory Channels cannot cross processes.
