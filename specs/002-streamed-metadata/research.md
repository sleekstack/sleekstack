# 5.2 research: streamed articles

## When an article streams

**Decision:** Add an article Loading page and reuse its existing Metadata Effect. Keep a blocking control in tests using the same realworld route with deferral disabled. Decide status at shell commit, never by a timing threshold.

**Rationale and evidence:** `apps/realworld/app/article/[slug]/page.tsx` declares article and comments. `_metadata.ts` in that folder reads the same article. There is no article Loading page. `packages/ui-vite/src/routes.ts` puts Page Metadata inside the wrappers and defers the Page's own Loaders under `loading.tsx`. `packages/router/src/server.ts` sets status when constructing the Response. A deferred lookup may now miss after 200. Preserve the existing early 404 assertion in `apps/realworld/test/article.test.ts` with a controlled early outcome, not a race against SQLite.

**Alternatives considered:** Waiting for a second existence query delays the shell and duplicates work. A test-only streamed Page would not deliver the real use. TanStack Query cannot own the Effect renderer or decide HTTP status (ROADMAP.md, Wrap TanStack).

## Late Head ownership

**Decision:** Retain per-document Head contributions and emit escaped, inert deltas with the existing swap. Use identical merge rules for the fixed inline script and `swapIn`. Recompute the CSP hash.

**Rationale and evidence:** `packages/ui/src/stream.ts` empties the shell collector and emits only body HTML on success. `packages/ui/src/head.ts` keys canonical by rel, meta by name/property and selects by depth then mount order. `packages/ui/src/string.ts` serializes Head marks. `packages/router/src/server.ts` cannot update `HEAD_HEADER` after the shell. `apps/realworld/server.ts` uses a hash for the script. Hydration already adopts matching elements.

**Alternatives considered:** Appending raw tags duplicates titles. Arrival order is not tree order. Waiting for hydration fails the paused-client case. Per-article executable scripts invalidate the fixed hash.

## Missing versus failed

**Decision:** Let the router classify `controlOf` and supply the existing missing Page to the renderer. Before commitment, check already settled boundary failures without waiting. After commitment replace the routed root and end that stream's article work. Preserve a separate unexpected-failure observation point for 5.3.

**Rationale and evidence:** `apps/realworld/modules/shared/loaders.ts` maps absence to `notFound`. `packages/router/src/boundary.ts` passes control through. `packages/ui/src/stream.ts` currently only redirects or reports failed fibers. `apps/realworld/app/not-found.tsx` supplies its own navigation and `packages/router/src/history.ts` recognizes a direct child marker. Replacing only the inner fallback would leave two headers and hydrate the wrong Page.

**Alternatives considered:** An HTTP redirect changes the address and starts another request. A numeric status or error message cannot identify router control reliably.
