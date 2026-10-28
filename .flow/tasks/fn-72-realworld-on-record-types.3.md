---
satisfies: [R3]
---
# fn-72-realworld-on-record-types.3 realworld: article lists and favorite share one Article record

Touches: [apps/realworld/src/routes/_home.tsx, apps/realworld/src/routes/tag/**, apps/realworld/src/routes/(guarded)/feed.tsx, apps/realworld/src/routes/profile/**, apps/realworld/src/modules/articles/**, apps/realworld/src/routes/article/**, apps/realworld/test/**]

## Description
Every article a list returns is pushed into the map, and favoriting updates the shared record, so the list, the article page and the profile favorites tab agree without a refetch.

**Size:** M
**Files:** `apps/realworld/src/routes/_home.tsx`, `apps/realworld/src/routes/tag/[tag].tsx`, `apps/realworld/src/routes/(guarded)/feed.tsx`, `apps/realworld/src/routes/profile/[username]/index.tsx` and `favorites.tsx`, `apps/realworld/src/modules/articles/application/lists.ts`, `apps/realworld/src/modules/articles/presentation/preview.tsx`, `apps/realworld/src/routes/article/[slug].tsx`, `apps/realworld/test/`

### Approach
- Drift from task 1: the article page fills the map from its loader only while the map is empty, so a revisit shows old values (another user's favorite count) until an evict. `push` carries no fetch time. A loader result of a navigation is fresher than anything pushed before that navigation, so decide here, with a test, whether pages push loader data on every entry (replacing) while writes push after; keep the older-response rule for overlapping in-flight loads. Apply the same rule to the article page task 1 built.
- Task 1 also let the app Store carry home's `pageAtom` between pages that show an article list (each page used to reset it): add a test that the home and tag pages still start at page zero after a navigation.
- Push each item of a returned `ArticleList` into the map where `useArticleList` yields data (`lists.ts`), and render previews from the records so a pushed update shows. Keep the query cache and its invalidation (`useStaleArticleLists`) for the list's membership.
- `Toggle` (`preview.tsx:9`) keeps calling `favorite`/`unfavorite`; after it succeeds push the answer. The button's `useOptimistic` stays and reconciles with the pushed value. A failed toggle changes nothing.
- Older-response rule: a list response older than a pushed value must not overwrite it; use the layer's own ordering (see how `push` and the acknowledgement stamp work in `packages/model/src/adapter.ts`) and add a test for it.

### Investigation targets
**Required**:
- `apps/realworld/src/modules/articles/application/lists.ts`, `presentation/preview.tsx:1-100`
- `apps/realworld/src/routes/_home.tsx:25-60` - list and toggle wiring
- `packages/model/src/adapter.ts` - `push`, ordering

### Acceptance
- [ ] Favoriting from a list updates the same article on the article page and the favorites tab without a refetch (named test)
- [ ] A failed favorite leaves every view unchanged; an older list response does not overwrite a newer pushed article
- [ ] Existing list, feed and pagination tests pass unchanged
- [ ] `pnpm turbo run test typecheck --filter=realworld` and `pnpm --filter realworld check` pass

## Acceptance
- [ ] TBD

## Done summary
TBD

## Evidence
- Commits:
- Tests:
- PRs:
