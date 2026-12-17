# 036 research: does a collection remove work?

## Scope and dependencies

**Decision:** Compare the existing settings table with a test-only, framework-independent live query over viewer-scoped slug membership. Use the existing `QueryClientTag`, Article Record Adapter and Table. Try `@tanstack/query-db-collection@1.5.4` with `@tanstack/db@1.0.0-rc.1.8` in isolation. Do not select either for production.

**Rationale and evidence:** `TANSTACK.md` describes a static comparison only. The [collection manifest](https://registry.npmjs.org/@tanstack%2Fquery-db-collection/1.5.4) lists Query Core `^5.90.15` and DB `^1.0.0-rc.0` as peers. The [collection declarations](https://unpkg.com/@tanstack/query-db-collection@1.5.4/dist/esm/query.d.ts) take a QueryClient. The [DB declarations](https://unpkg.com/@tanstack/db@1.0.0-rc.1.8/dist/esm/index.d.ts) expose a live query adapter. Query Core 5.104.1 is already in use. Neither candidate is locked here. Verify peer resolution, one client instance, reactivity, cleanup and rollback in the trial. A version range does not prove these work.

**Alternatives considered:** Reject a second Query client, framework bindings, and replacing `packages/db`. Keep the phase 3 Table if a collection needs another mutable article cache or duplicates the removed work.

## Identity and comparison

**Decision:** Measure whether live membership removes local row reconciliation. Resolve displayed fields from the Identity Map. Keep sorting, filtering and selection in Table. Exercise a title change that changes the slug and a second one that preserves it.

**Rationale and evidence:** `apps/realworld/modules/shared/loaders.ts` accumulates all pages of 100. `apps/realworld/app/(guarded)/settings/_my-articles.tsx` uses local loaded rows, slug keys and `Effect.partition`, removes successes after settlement and retains refused selections. It does not demonstrate optimistic rollback. `apps/realworld/modules/articles/application/lists.ts` caches pages by path, page and viewer and marks them stale without immediate refetch. `apps/realworld/modules/articles/domain/record.ts` uses slug as id. `apps/realworld/app/(guarded)/editor/_editor.tsx` pushes the returned article and evicts a changed slug. `apps/realworld/modules/articles/application/record.ts` orders pushes per slug. This does not prove that an old list or delayed adapter read cannot restore the old key.

**Alternatives considered:** A full article collection with bidirectional synchronization makes ownership ambiguous. One optimistic batch that rolls back both rows contradicts partial success. Trial independent per-slug operations. Count any new invalidation, stale-result guard, rollback or subscription code against the proposed simplification. No net removal means retain phase 3 even if behavior passes.
