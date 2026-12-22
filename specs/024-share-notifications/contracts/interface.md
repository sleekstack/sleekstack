# 024 proposed interfaces

## Server configuration

`@sleekstack/realtime/postgres` exports `postgresRealtime({ url: Redacted.Redacted<string> })`, a scoped Layer providing `Realtime`. Use `PgClient.layer` internally. Keep configuration and initial driver errors typed (`ConfigError` and `SqlError`) up to the app startup boundary. Invalid settings fail startup without printing credentials. Transient transport failures enter retry, not a silent switch to memory.

Conduit's Config module reads optional redacted `CONDUIT_REALTIME_POSTGRES_URL`. Absent selects `memoryRealtime` even with a Postgres inbox. Present selects the same trusted broker database on web and Worker. Require a direct or session-pooled connection. Never use a Public variable. No broker installation, provisioning or credentials ship with the default image.

## Realtime

- Retain `publish(channel, data)` and scoped `subscribe(channel)` JSON streams. Add an optional second subscribe argument `{ onReady?: Effect.Effect<void> }` for notification of confirmed broker subscriptions, including resubscription. Existing callers and one-argument drivers still work. Do not inject sentinel messages into ordinary streams.
- Use one fixed SQL channel `sleek_realtime_v1`. Encode `{ v: 1, channel: string, json: string }` as UTF-8 JSON, less than 8000 bytes on standard Postgres. Reject malformed or oversized envelopes with a sanitized diagnostic, never truncate or forward. Use `PgClient.notify` and `listen`, not identifier interpolation. Fan out by exact Channel, including to the sender's local followers via LISTEN. Do not echo locally a second time.
- Register the local queue and readiness callback before starting or joining the shared listener. First snapshot does not wait on a failed broker. On LISTEN confirmation refresh all active snapshot streams, closing the startup gap. On queue failure release its scope and retry from 1 second up to 30 seconds. Bound publish to 2 seconds. Handle transport failure without failing the saved Notification or repeating Mail. Remove callbacks on cancel. Stop listening when unused.
- Extend `sse(channel, options)` with optional `snapshot: Effect.Effect<number>` (dependencies already provided) and `refreshInterval` (default 30 seconds for snapshots). Without snapshot keep existing wire behavior. With snapshot serialize initial, ready, publication and interval reads as in [data model](../data-model.md). Capture `Notifications` and viewer ID in the Controller before returning the body. Never apply broker values to the bell. Preserve cancellation and heartbeat.

## SC-001 test barrier

In the built test only, have the web child acknowledge readiness to the parent out of band (for example, test IPC). For both open streams, observe confirmed LISTEN and completion of the initial snapshot and confirmation refresh, including any coalesced trailing read. Acknowledge only after both triggers have been processed and neither stream has a queued or active read. An initial SSE frame, `onReady` alone or a delay is not proof: unchanged counts produce no second frame.

Only after this bounded barrier may the parent queue the Worker follow. Trace the publication-triggered read through Ada's next data frame. Fail on timeout, reconnect, renewed LISTEN confirmation or any safety read from stream opening through that frame. Do not gate production snapshots on LISTEN, change the fallback interval or add SSE frames.

## Conduit HTTP and browser

`GET /live/notifications` takes only the Session cookie as authority. On every open or reconnect run `asViewer(requireViewer...)`. Missing, invalid or expired Session: 401, empty body. Ignore recipient selectors: Ben requesting Ada's ID gets only Ben's Channel. No wildcard or cross-origin access.

Success: 200, `text/event-stream; charset=utf-8`, `Cache-Control: no-store`, `X-Accel-Buffering: no`. Send `: open` then `data: 2` for a count of two, each terminated by a blank line. Keep `: ping` comments. First data is a current count, not replay. Ignore duplicate values. No text, URLs, account ID or event history. On broker recovery an unchanged count needs no new frame.

Use `follow` with a nonnegative integer Schema. On viewer changes deactivate the old source before rendering the new account. Use only that viewer's Loader until the new source synchronizes. Close on unmount and ignore stale callbacks. No change to generic numeric publishers or public inbox methods.
