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
TBD

## Evidence
- Commits:
- Tests:
- PRs:
