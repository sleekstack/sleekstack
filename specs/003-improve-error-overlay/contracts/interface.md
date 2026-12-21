# Development-only interface

`serverServices()` remains the entry point. Keep `sleekstack check --json`, Analyzer codes and public Error pages unchanged. The following private event names are proposed for the Vite client and server.

| Event                | Direction           | Payload and result                                                                                                                                                                                                                                           |
| -------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sleek:checks:ready` | Client to server    | After listeners attach, request the latest completed snapshot for this socket only.                                                                                                                                                                          |
| `sleek:checks`       | Server to clients   | `{ session, revision, findings }` including empty arrays. Replay to requester, broadcast new snapshots. Replace, never append.                                                                                                                               |
| `sleek:map`          | Client to server    | `{ id, frames }` from `error`, `reportError` or `unhandledrejection`. Bound frame count and size. No arbitrary file reads, external URL fetches or server module transforms.                                                                                 |
| `sleek:mapped`       | Server to requester | `{ id, loc? }`. Resolve the first valid original app position under the dev root. Strip Vite query parameters for lookup but validate version. Convert browser line/column to zero-based map offsets then back to editor coordinates. Omit unverified links. |

Show all current distinct check messages and locations together. Keep each location actionable through Vite's editor mechanism. Runtime reports remain accessible when findings change or clear. Keep the message on mapping failure, without a transformed link labeled original. Render messages as text.

## Stream boundary with 002

`start` records an unexpected post-shell cause via the router error sink. Only when the dev hook exists, map it with the SSR mapper and append an escaped inert report template on the affected response before document close. Drain buffered reports on stream flush, not by reading the whole body. The dev client scans existing markers and watches for later ones. Keep public recovery and status intact. Suppress reports for handled results, NotFound, Redirect and interruption.

Never write diagnostic bytes into a Shared page or Transfer. Attach reporting outside cache storage, only for the live rendering request, never a cache hit or revalidation. No hook means no report transform, client injection, Vite controls, raw messages, stacks or locations. Test unparsed response bytes as well as the visible document.
