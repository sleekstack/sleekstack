# 020 research: bounded reuse

## Freshness and ownership

**Decision:** Add optional `pageCache.stale` in seconds to `@sleekstack/start`. Set 30 in Conduit. Keep the two Page exports at 60. Store both deadlines with one versioned response and retain it only through hard expiry.

**Rationale and evidence:** `packages/start/src/pageCache.ts` already stores status, headers and body together. `packages/cache/src/memory.ts` and `packages/cache/src/database.ts` use Effect Clock and discard hits at equality. The old TTL would remove the only copy at 60. Use completion time, not request time. Preserve the existing one-year limit for `revalidate = false` without adding stale time.

**Alternatives considered:** A new Page export requires changes to `PAGE_EXPORTS` in `packages/ui-vite/src/routes.ts` for no difference between these feeds. HTTP stale directives cannot enforce Session bypass or publication. TanStack Query owns lists in `apps/realworld/app/_home.tsx`, not response headers, encoded Loader data or Cache tags (Wrap TanStack).

## Race with publication

**Decision:** Extend the Cache stores with atomic generation checks and a single refresh owner per variant and generation. Share this protocol with 019, not a second invalidation system. Check both the global `page` and locale-neutral path generations. Invalidate even absent entries. Serialize generation changes and conditional writes in the store, not around rendering.

**Rationale and evidence:** `packages/cache/src/cache.ts` maps `revalidatePath` to tag deletion. Deletion alone cannot stop a later set. `apps/realworld/modules/shared/services/cache.layer.ts` selects the database shared across processes. `apps/realworld/modules/articles/services/articles.ts` already invalidates after publication.

**Alternatives considered:** A local Promise map alone misses other processes. A read followed by an unconditional set races. A database transaction held through a Loader can block publication. Use short transactions and renewable ownership with a fenced token; interrupt the render if ownership is lost.

## Anonymous regeneration

**Decision:** Run one app-scoped Effect with independent request services on a stale hit, release ownership on all exits, and allow retry on the next visit. Keep blocking misses for 020. Use the same complete-result test for forced preparation, including failed Loaders rendered as fallback content.

**Rationale and evidence:** `packages/start/src/start.ts` checks Sessions before lookup but `signedOut` only strips cookies. Build a clean GET from the resolved public variant rather than inheriting credentials, preferences or cancellation. `apps/realworld/test/page-cache.test.ts` checks favorites and encoded viewer; extend it to count store operations and compare both visit orders.

**Alternatives considered:** Replaying the triggering request leaks context. A timer per Page refreshes unused variants. Extending TTL on failure violates the second-90 cutoff.
