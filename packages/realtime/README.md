# @sleekstack/realtime

Live updates over Server-Sent Events: the server publishes on channels, open streams follow them, and the browser follows a stream with an atom. A guide is at [`/docs/realtime`](../../apps/docs/content/docs/realtime.mdx); `apps/realworld/app/live/notifications/route.ts` is the example.

| Export                          | What it does                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Realtime`, `RealtimeService`   | The Tag: `publish(channel, data)` and `subscribe(channel)`                                       |
| `memoryRealtime`                | `Realtime` in this process's memory                                                              |
| `publish(channel, data)`        | Sends `data` as JSON to every stream following `channel`                                         |
| `sse(channel, { heartbeat })`   | A `text/event-stream` answer following `channel`, for a Controller                               |
| `follow(url, schema)`           | The decoded messages of the stream at `url`, over `EventSource`: a Stream for `Atom.make`         |
| `SseOptions`                    | The options of `sse`                                                                             |
