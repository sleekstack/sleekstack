# 021 interface: cold Shared page delivery

## HTTP

No new Page export or client API. A direct anonymous GET for Home or a selected tag with no reusable copy returns a readable body. The header and Loading page must be readable while the feed Loader is held. Do not promise network chunk sizes. A successful response contains one final feed, its matching encoded Loader data and 002's Metadata updates. Replay through the same document wrapper and CSP, with no second Loader execution or duplicated head tags after hydration.

A known missing Page returns 404 before the shell. A late missing result keeps the sent status and replaces the waiting content with the applicable missing page, without Page Metadata. Neither is stored. Redirects, late navigation, failures, disconnects and cookie writes also exclude reuse. Session requests bypass reads, capture and writes and return `Cache-Control: private, no-store`.

## Package handoff

- UI reports boundary outcomes and final transfer completion to an optional server-side observer. Router combines these with Loader exits and 002's typed missing/redirect handling. Preserve `handle` returning `Promise<Response>`; pass the observer through options, not a wire header. Settle once on success, failure and cancellation.
- Start owns the observer and request services. Record cookie attempts through completion even after headers are sealed. Verify final header rules. Forward `cancel(reason)` from `inDocument` through capture to the reader; propagate stream errors and clean up fibers. Never treat a cancelled read returning `done` as success. The delivery boundary is normal body consumption, not proof of TCP receipt.
- A fresh or permitted stale hit follows 020. Cold capture uses the same atomic commit. Anonymous refresh and forced prerender must actively drain, not depend on a visitor. Generate using only configured origin, resolved locale and public path/query. `revalidatePath` invalidates every variant of the locale-neutral path, including pending attempts. No changes to browser navigation.
