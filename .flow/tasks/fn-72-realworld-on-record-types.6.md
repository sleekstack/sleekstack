---
satisfies: [R6, R8]
---
# fn-72-realworld-on-record-types.6 realworld: evict every record when the viewer changes, architecture rules

Touches: [apps/realworld/src/routes/_auth.tsx, apps/realworld/src/routes/_layout.tsx, apps/realworld/src/modules/**, apps/realworld/src/layers.ts, apps/realworld/test/**]

## Description
Sign-in, sign-out and register clear the map, and the architecture tests learn the new layout.

**Size:** S
**Files:** `apps/realworld/src/routes/_auth.tsx`, `apps/realworld/src/routes/_layout.tsx` (sign-out), `apps/realworld/src/modules/*/index.ts`, `apps/realworld/test/architecture.test.ts`, `apps/realworld/test/records.test.ts`

### Approach
- Drift from task 5: if every record is evicted while the editor or settings page is open with an untouched form, the form goes blank: evict after the navigation (already noted). Saving settings does not update or evict the user's own Profile record: after a username change an old Profile record stays under the old name; evict it (and push the new Profile) where settings saves, or note why it is harmless.
- Drift from task 4: comments render from Comment records, so evicting every record while the article page is on screen blanks its comments until the next navigation; evict after the sign-in/out navigation (already noted). The identity and comments modules hold their own copy of task 3's ordering rule (`modules/identity/application/record.ts`, `modules/comments/application/record.ts`); clear their write timestamps in the same helper.
- Drift from task 3: evicting a record does not clear its write timestamp in `record.ts`; the view then falls back to the loader or list value, which is correct. Clear the timestamps too if it stays simple.
- Drift from task 1: evict AFTER the sign-in/out navigation settles. If the article page is still showing when records are evicted, it refills from the old viewer's loader data.
- One helper that evicts every record type's ids (the model layer has `evict(id)` per record; if no clear-all exists, iterate the known ids; do not add a model feature, note the gap in the spec instead). Call it on sign-in, sign-out and register, after the answer is pushed.
- A failed login evicts nothing.
- Extend `architecture.test.ts` for records in domain, adapters in infrastructure, composition only in `layers.ts`, as the existing rules phrase it.

### Investigation targets
**Required**:
- `apps/realworld/src/routes/_layout.tsx`, `_auth.tsx` - sign-out and sign-in
- `apps/realworld/test/architecture.test.ts` - the rules to extend

### Acceptance
- [ ] After sign-out the same article renders `favorited: false` and `following: false`; after sign-in the previous viewer's flags are gone (named tests)
- [ ] A failed login leaves the map unchanged
- [ ] Architecture tests cover the new modules; `pnpm turbo run test typecheck --filter=realworld` and `pnpm --filter realworld check` pass

## Acceptance
- [ ] TBD

## Done summary
When the viewer changes (sign-in, sign-out, register, a new username), every record is now evicted, and a new architecture test places the records layer. This task resumed a killed worker's uncommitted tree. Every hunk was checked against the Approach: no mutation from its red checks and no backup file was left behind. The worker's one typecheck error (test/auth.test.ts:350) is fixed by typing `held()` as `Array<Option<unknown>>`.

### Eviction
- **Where (`routes/_layout.tsx`):** the layout reads `viewer` and compares it with the viewer of the Store's last page. On a change it runs `evictArticles`, `evictComments` and `evictIdentity(name)` before the page renders. That is after the navigation, so a page still on screen never refills from the old viewer's loader data, and comments never go blank. The first page in a Store, and a viewer the browser could not load, evict nothing. A failed login does not navigate, so it evicts nothing.
- **Per module:** each module's application `record.ts` remembers, per Store, the ids its own helpers pushed. Its evict removes those ids and clears its write ticks: the articles' `acked`, and the identity module's follow `acked` (task 3 and task 4 drift). Comments keep no ticks. The new viewer's own Account is kept, because login or register pushed it. Every record push in `src/` goes through these helpers. The only direct `evict(id)` calls left are the rename and delete evicts from tasks 4 and 5.
- **Task 5 drift (old Profile after a username change):** a new username is a viewer change, so the Profile record under the old name is evicted, along with every other record. The new Profile is not pushed at save time: the profile page pushes it when it is next opened.
- **Model gap (nothing added to @sleekstack/model):** the model can only evict one id at a time. The bookkeeping above works around that, and the gap is written into the spec's Architecture section.

### Tests
`test/auth.test.ts`, "every record is evicted when the viewer changes, with the app Store":
- "after sign-out the same article renders favorited: false and following: false, in the list and on its page" (AC1). It also checks that the article's Comment record and the reader's Account record are gone on `/`.
- "after sign-in the previous viewer's flags are gone" (AC1)
- "a viewer change found on the article page evicts before the page renders: its comments still show"
- "a failed login leaves the map unchanged" (AC2)
- "a new username evicts the viewer's Profile record under the old one"

`test/architecture.test.ts`: "Record Types and their adapter Tags are domain, adapter Layers infrastructure, and only layers composes them" (AC3).

Red checks: seven mutations, each applied to a copy-backed file, restored by a trap, and confirmed by an unchanged `git diff` hash afterwards. Each one failed its test:
- no evict
- article ticks kept
- identity ticks kept
- evict on every page (fails the failed-login test)
- comments not evicted
- Accounts kept
- an adapter Live named outside infrastructure and layers

### Gates
- **Baseline:** green via handoff. Task 5 verified 06883050 green, and HEAD has moved since only by `.flow/` commits. The tree held the previous worker's uncommitted edits, so the baseline was not run again.
- **Results:** `pnpm turbo run test typecheck --filter=realworld` passes (13 files, 187 tests, both tasks cache misses). `pnpm --filter realworld check` is clean. Prettier is clean on the changed files. `pnpm-lock.yaml` is untouched.
- **Routes:** no change to how a user reaches a feature.
- **Not mutation-tested:** the evict-before-render ordering, because no cheap mutation exists. The article-page test guards it.

stage: impl-review - skipped(config: REVIEW_MODE=none)
Tier: implementer (actual: claude-opus-5-5)
## Evidence
- Commits: 6a7d393ce608bd7f46c7106adf27b1887e88dac3
- Tests: pnpm turbo run test typecheck --filter=realworld, pnpm --filter realworld check, baseline: green via handoff (task 5 post-gate at 06883050; only .flow/ changed since)
- PRs: