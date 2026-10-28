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
Article lists and the favorite button now share one Article record. `useArticleList` pushes every article it shows into the map. Previews and the heart button read the record, and a successful toggle pushes the server's answer, so the list, the article page and the favorites tab show the same article.

### How the pushes are ordered (`articles/application/record.ts`)

`push` carries no fetch time, so the app keeps its own ticks per Store:

- **Writes:** `pushWritten` records an acknowledgement tick for the article's slug.
- **Fetched list pages:** `loadArticles` wraps the `queryFn`. It takes a tick when the fetch starts and skips any article whose write was acknowledged after that tick.
- **Page entry (drift 1, decided):** `enter` pushes a page's loader result the first time the Store sees that result, and it replaces what the map holds. The one exception is an article written after the previous page was entered: the router does not say when a load started, and a hover prefetch can be older than the favorite, so that write is kept.
- **Article page:** `useArticle` follows the same rule. A revisit now shows the reloaded loader value, such as another reader's favorite count. Before, the map won for the app's lifetime.

### Drift 2 (home `pageAtom`)

There is no carry-over. The plain atom is dropped while no page reads it, as ADR 0058's consequence says, so `_home.tsx` needs no code change. A test pins this behavior. Making `pageAtom` `keepAlive` makes that test fail, so the test can catch a carried page.

### Tests

`test/feed.test.ts`, "one Article record behind every list and page, with the app Store":
- "favoriting in a list shows on the article page with no call, and on the favorites tab" (AC1)
- "a favorite the server refuses changes no view: the Article record keeps its value" (AC2)
- "an older list response does not overwrite a newer pushed article: a tag list prefetched before the favorite shows it" (AC2)
- "the home and tag pages start at page zero after a navigation" (drift 2)

`test/records.test.ts`:
- "a list fetch that started before a write was acknowledged does not overwrite its answer; a later one does" (the fetch path of the same rule)
- Task 1's revisit test is rewritten for the drift-1 decision. A second reader favorites the article between visits, and the revisit now shows count 1 from the reloaded loader. The old version asserted that the map won.

Red check: each new guard test failed against a deliberately broken version (ordering ignored, push before the call, the old push-only-while-empty rule), and the 3 cross-page tests failed before the change. The existing list, feed and pagination tests are unchanged and pass.

### Notes and gaps (nothing added to @sleekstack/model)

- **Model gap:** `push` cannot take a `startedAt` or set `ackedAt`. `ingest` and `stamp` already order `find` against `commit`, but they are internal. The app therefore keeps its own ticks.
- **Router gap:** loader results carry no load-start time. The entry rule uses the previous page's entry as a lower bound, so the first page entered after a write shows the write's answer, not a fresher loader value. The entry after that replaces it.
- **"Without a refetch":** the article page in AC1 makes no call (its loader was prefetched). The favorites tab still reloads its loaders, which give list membership, and the router reloads loaders on every navigation. The record itself is never fetched.
- **Task 5:** `pushWritten` is the write-side push. It is not exported from the module index yet. Export it when the editor's writes need it.
- **Task 6:** an evict empties the record, but its ack tick stays. The next entry may skip that article, and the view then falls back to its loader or list value, which is still correct.
- Baseline: green via handoff (verified at 1d5c2310; HEAD has moved since only by `.flow/` commits). After the change: 13 files and 173 tests pass, typecheck passes, `sleekstack check` is clean, and Prettier is clean apart from the two generated `.d.ts` files, which were already unformatted. `pnpm-lock.yaml` is untouched.

stage: impl-review - skipped(config: REVIEW_MODE=none)
Tier: implementer (actual: claude-opus-5-5)
## Evidence
- Commits: 43564595c33acfd64f4c5e1f949757ab88f43bfd
- Tests: pnpm turbo run test typecheck --filter=realworld, pnpm --filter realworld check
- PRs: