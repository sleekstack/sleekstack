# @sleekstack/realtime

Live updates over Server-Sent Events. A Controller can forward Channel messages or read a fresh count from the database when a message arrives. A guide is at [`/docs/realtime`](../../apps/docs/content/docs/realtime.mdx); `apps/realworld/app/live/notifications/route.ts` is the example.

| Export                        | What it does                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `Realtime`, `RealtimeService` | The Tag: `publish(channel, data)` and `subscribe(channel)`                                                      |
| `memoryRealtime`              | `Realtime` in this process's memory                                                                             |
| `publish(channel, data)`      | Signals current followers with JSON. No replay. Postgres publication times out after two seconds.               |
| `postgresRealtime({ url })`   | Shared Channels via `LISTEN` and `NOTIFY`. Import from `@sleekstack/realtime/postgres` and pass a redacted URL. |
| `sse(channel, options)`       | A `text/event-stream` response. Set `snapshot` to send the current numeric value instead of each message.       |
| `follow(url, schema)`         | The decoded messages of the stream at `url`, over `EventSource`: a Stream for `Atom.make`                       |
| `SseOptions`                  | `heartbeat` (default 15 seconds), `snapshot` and `refreshInterval` (default 30 seconds)                         |
| `SubscribeOptions`            | Optional `onReady` Effect after each confirmed `LISTEN`, including recovery. Use it to refresh saved state.     |
