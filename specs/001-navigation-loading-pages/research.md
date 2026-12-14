# 5.1 research: browser navigation

## Where to show the Loading page

**Decision:** Generate a browser-only pending render path from the same wrappers as the Page. Keep the common layout mounted. Switch its child at the deepest applicable `loading` wrapper. Start the existing resolve once and publish pending only if data still waits at the next paint opportunity.

**Rationale and evidence:** `packages/ui-vite/src/routes.ts` constructs `wraps` outer first (layout, loading, error per folder), combines layout and Page Loaders and marks Page Loaders deferred. `packages/router/src/resolve.ts` only skips those on the server. `packages/router/src/history.ts` waits for resolve before calling `show`. `packages/ui/src/dom.ts` clears the old generation on mount. Merely rendering another root can remove the header. Use a stable reactive child under the shared layout, including on first hydration. Retain the old layout while destination layout dependencies settle. Do not mount an unchecked guarded layout.

**Alternatives considered:** Reusing the server streaming flag in the browser would change control flow and can miss declared Loaders not read during render. A timer or a global fallback cannot choose the right folder. ROADMAP.md retains this router: TanStack Query owns feed queries, not Effect navigation or generated wrappers.

## Back and races

**Decision:** Reserve a history entry when a waiting push first shows its Loading page. Finalize by replacement. Give every visit its own identity and Loader writes. Interrupt the old fiber and invalidate its commits synchronously.

**Rationale and evidence:** `history.ts` currently pushes after resolve. Back during a delayed Home visit would skip the article. Its `current === rec` check only protects cleanup. `packages/router/src/loader.ts` shares in-flight reads and restores `prior` on interruption. Reusing the first A's unfinished read can corrupt a second A. Keep unused link prefetch eligible, not a superseded visit's reads.

**Alternatives considered:** Comparing paths fails A/B/A. Cancellation alone cannot revoke completed promises or queued DOM work. Pushing every click early would change immediate redirects and visits without a Loading page.

## Recovery

**Decision:** Add a `(home)` Error page using `ErrorProps.retry`. Propagate the first Global Feed and tag list failure to it on browser visits. Keep subsequent pagination, optional tags, other lists and document rendering on their current paths.

**Rationale and evidence:** `apps/realworld/app/_feed.tsx` and `apps/realworld/app/_home.tsx` turn first-load failures into inline text. `(home)` has `loading.tsx` but no Error page. `packages/router/src/boundary.ts` already separates control flow and exposes Retry. Replay the held failure inside the destination Error page scope before the inline catch, only for the selected primary Loader.

**Alternatives considered:** Treating every Loader error as fatal breaks optional tags and viewer recovery. Reloading loses navigation state.
