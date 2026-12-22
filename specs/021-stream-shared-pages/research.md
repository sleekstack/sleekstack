# 021 research: first delivery

## One render, two uses

**Decision:** Replace the cold GET buffer in `@sleekstack/start` with a pull-driven pass-through. Copy bytes in order while forwarding them. Save only after clean end and a positive renderer outcome. Replay the complete wire representation with its original head header and payload. Keep explicit preparation and 020 refresh as fully drained consumers.

**Rationale and evidence:** `packages/start/src/pageCache.ts` awaits `response.text()` before answering. `packages/router/src/server.ts` already selects `renderToStream` for Deferred loaders. `packages/ui/src/stream.ts` sends a shell, ordered swaps and the final transfer. Replaying all of them preserves the same render without a second data fetch.

**Alternatives considered:** A detached `tee()` reader can finish after the visitor cancels. Rendering again can mismatch the Loader data. TanStack Query cannot own the framework's shell, Metadata or delivery lifetime (Wrap TanStack).

## Completion is more than HTTP status

**Decision:** Carry a typed, request-local completion signal through UI, router and start. Extend 002's late Metadata and missing-page handling. Observe declared Loader exits before component recovery. Require all expected boundaries, final Metadata and transfer to succeed, and no cookie writes through completion.

**Rationale and evidence:** `packages/ui/src/stream.ts` can call `onError`, emit a navigation or skip an interrupted fiber and still close. `apps/realworld/app/_home.tsx` can display `LoadFailed` on an Effect failure. A late missing result keeps 200 under `specs/002-streamed-metadata/spec.md`. Status and end of body alone cannot distinguish these from an empty feed.

**Alternatives considered:** Searching HTML for failure strings is language-dependent. Adding a late HTTP header is impossible once the shell leaves. Waiting for all Loaders defeats the first visit.

## Cancellation and invalidation

**Decision:** Propagate cancellation from Node through the document wrapper to the source reader. Use 020's conditional store write. Do not share a live reader between visitors.

**Rationale and evidence:** `packages/start/src/node.ts` destroys the outgoing stream on close, but `inDocument` currently drains in `start` without an upstream cancel handler. `packages/ui/src/stream.ts` already interrupts boundary fibers on cancel. An older visitor can finish after publication without permission to store.

**Alternatives considered:** Caching the shell first exposes incomplete HTML. Deleting on failure can remove another visitor's good result. Keep staged bytes private and discard only that attempt.
