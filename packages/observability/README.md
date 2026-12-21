# @sleekstack/observability

A health route and OpenTelemetry tracing. Request logs and `LOG_LEVEL` are in `@sleekstack/start`. A guide is at [`/docs/observability`](../../apps/docs/content/docs/observability.mdx); `apps/realworld/app/healthz/route.ts` is the example.

| Export                        | What it does                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| `health(checks, { timeout })` | Runs the checks at once: 200 `{ status: 'ok', checks }` when all pass, else 503                     |
| `tracing({ serviceName })`    | Exports the spans as OTLP/HTTP to `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`; nothing when it is unset    |
