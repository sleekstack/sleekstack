---
satisfies: [R1, R2, R7]
---
# fn-72-realworld-on-record-types.1 realworld: Article record slice and the Identity Map lifetime finding

Touches: [apps/realworld/src/modules/articles/**, apps/realworld/src/layers.ts, apps/realworld/src/pages/loaders.ts, apps/realworld/src/routes/article/**, apps/realworld/test/**]

## Description
The early proof point: one Record Type (Article, id = slug) with an adapter over `ArticlesApi`, filled from the loader's data and read by the article page, with the Store's lifetime under the router established and recorded.

**Size:** M
**Files:** `apps/realworld/src/modules/articles/domain/record.ts` (new), an adapter file under `apps/realworld/src/modules/articles/infrastructure/` (new), `apps/realworld/src/modules/articles/index.ts`, `apps/realworld/src/layers.ts`, `apps/realworld/src/pages/loaders.ts`, `apps/realworld/src/routes/article/[slug].tsx`, a new `apps/realworld/test/records.test.ts`

### Approach
- DONE already (commit 49385ba7, `apps/realworld/test/records.test.ts`): the lifetime finding: one Store per page (see the spec's Architecture). Task 8 adds `startRouter({ store })`; this task now builds the slice on top of it: realworld's `main.tsx` creates one app Store and passes it, and the evidence test is extended to `/a` to `/b` to `/a` keeping the record without a refetch. Original note, kept for reference: first find out, before building: where the router creates the `Store` (`packages/router/src/resolve.ts` `RouterProvided`, `startRouter`) and whether it lives for the app or each page, and how a server-rendered page's loader data (`Transfer`, hydration) can reach the map on the client. Write the answer as a short `## Findings` note in `apps/realworld/README.md` (the README task finishes it) and in this task's done summary.
- `defineRecord('article', { fields, adapter })` where fields are the existing `Article` Schema fields plus `id`; the adapter maps `Article` to the wire form (`id: slug`). Keep the domain Schema as the API contract: derive the record from it instead of redefining its fields where the types allow.
- The adapter calls `ArticlesApi` (`virtual:sleek/rpc`); compose it in `src/layers.ts` (`AppLive`, the only importer of infrastructure).
- The article page pushes the loader's article into the map and reads `Article.atom(slug)` (or `useRecord`); hydration must not make a new request. Guard a response older than a pushed value (ADR 0041 acknowledgement rules apply to `find`; check what `push` does for an older loader value).
- If the Store is per page, stop after the finding and write it down; do not build workarounds.

### Investigation targets
**Required**:
- `packages/router/src/resolve.ts` and the router's start code - Store lifetime
- `apps/realworld/src/pages/loaders.ts:30-80` - loaders and `ArticlesApi` use
- `apps/realworld/src/routes/article/[slug].tsx` - the page
- `apps/realworld/src/layers.ts` - client composition root
- `apps/showcase/src/pages/model.tsx:128-200` - a records demo with `useRecord` and `related`
- `docs/adr/0041-records-layer.md` - the layer's rules

### Acceptance
- [ ] The Store's lifetime and the SSR-to-map path are written down with evidence (a test or a measured run)
- [ ] The article page reads the Article record filled from loader data; a hydrated page makes no new call (named test)
- [ ] A `find` failure is the page's existing not-found or error handling
- [ ] `pnpm turbo run test typecheck --filter=realworld` and `pnpm --filter realworld check` pass

## Acceptance
- [ ] TBD

## Done summary
The Article record slice is built on the app Store. `ArticleRecord` (id = slug) lives in the articles domain, and `ArticleAdapterLive` over `ArticlesApi.get` is in `infrastructure/` and composed by `AppLive`. `main.tsx` gives `startRouter` one app Store. The article page reads the record through `useArticle`, which pushes the loader's article only while the map has none.

### Findings (R1)

- **Lifetime.** By default, `startRouter` mounts every page in a new Store, so the Identity Map lasts one page (commit 49385ba7). With `store` (task 8, ADR 0058), which realworld's `main.tsx` now passes, the map lives for the app.
- **SSR to map.** Record atoms are not serialized. The loader's article reaches the hydrated page through the router's `Transfer`. On its first render the page pushes it into the client map, with no call.
- **Evidence (`apps/realworld/test/records.test.ts`):**
  - "without a store, lives for one page ..." pins the default.
  - "the Article record with the app Store / the hydrated article page fills it from loader data with no call; /article -> / -> /article keeps it, and the page reads the map, not the reloaded loader" runs the real app. Hydration makes no call. The record is still in the map on `/`. A value pushed meanwhile (favoritesCount 9) is still what the page shows back on the article.
  - "find goes through the adapter over ArticlesApi: id is the slug, and an unknown slug fails typed NotFound" covers R2's typed-failure case for Article.
  - Red check: with the page change reverted, the app-Store case fails.

### Gaps and notes for later tasks (nothing built in @sleekstack/model)

- **Model gap:** `push` carries no fetch time, so a loader value cannot be ordered against a pushed one. The page therefore fills from the loader only while the map is empty, and after that the map wins for the app's lifetime. Changes made elsewhere (another user's favorite count) show only after an evict or a reload. A `push` stamped like `find`'s `startedAt` would let a fresh loader value replace an older one.
- **Loaders still reload.** The router reloads a route's loaders on every navigation. Back on the article it calls `IdentityApi.current`, `ArticlesApi.get` and `CommentsApi.list`. "No refetch" holds for the record (no `find`), not for the network.
- **Task 6:** an evict while the article page is shown makes its next render refill from that page's loader data, which belongs to the old viewer. Evict after the navigation that follows sign-in or sign-out, not before it.
- **AC3:** the page never calls `find`. A loader `NotFound` still gives the existing 404, and other loader failures still show the existing error line. `find`'s own failure is typed (tested).
- **App Store side effect (untested):** home's plain `pageAtom` now carries over between pages that both read it (`ArticleFeed`). Before, every new page reset it. No test starts the full app with a store, except the records test.
- **Outside Touches:** `src/main.tsx` was changed because the dispatch directs it. `test/architecture.test.ts` rules were widened: domain may import `@sleekstack/model` and `@sleekstack/start/client` (error types), infrastructure may import `virtual:sleek/rpc`, and main may import `@sleekstack/core`. The README `## Findings` note is left to task 7.
- The Article adapter's `save` is a defect, because writes stay service calls (no `commit`).

Baseline: green (`pnpm turbo run test typecheck --filter=realworld`, `pnpm --filter realworld check`, pre-edit). After the change: 13 files and 164 tests pass, and the check is clean. `pnpm-lock.yaml` is untouched.

stage: impl-review - skipped(config: REVIEW_MODE=none)
Tier: implementer (actual: claude-opus-5-5)
## Evidence
- Commits: 76d6c7064c9531d8d37bb4c8a089246d9d7f8f40
- Tests: pnpm turbo run test typecheck --filter=realworld, pnpm --filter realworld check
- PRs: