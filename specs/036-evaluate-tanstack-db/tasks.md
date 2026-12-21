# Tasks: Evaluate TanStack DB for My articles

**Input**: `specs/036-evaluate-tanstack-db/` on `effect-4`, 2026-12-13.

**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md). Roadmap 3.3 only.

**Tests**: Package and Conduit tests are required. Write tests before each implementation and confirm that a broken trial fails. Record baseline behavior separately from trial expectations.

## Format: `[ID] [P?] [Story] Description`

`[P]` marks independent work within the indicated group. Each story label maps to the spec.

## Path Conventions

Paths start at the repository root. `data-model.md` citations use the state table's labels and prose fields, including spaces. Keep all candidate code in a disposable test workspace. Do not ship a switch or change server storage.

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 Run the existing settings, feed, identity, record and package checks in `specs/036-evaluate-tanstack-db/quickstart.md` on SQLite. Record revision, baseline failures and skips in `specs/036-evaluate-tanstack-db/decision.md` before adding candidates.
- [x] T002 Pin trial-only dev dependencies `@tanstack/db@1.0.0-rc.1.8` and `@tanstack/query-db-collection@1.5.4` in `packages/query/package.json` and `apps/realworld/package.json`. Verify peers and Query Core resolution in `pnpm-lock.yaml`. Capture the temporary delta for cleanup.

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T003 [P] Add an architecture test in `apps/realworld/test/architecture.test.ts` to reject production imports of the trial and collection packages. Exercise the rule with a forbidden import sample.
- [x] T004 [P] Add a lifecycle probe in `packages/query/src/__tests__/collection-trial.test.ts` for the supplied Query client, subscription counts, live emissions, inert server render, hydration without refetch and disposal. Reject a second client or mutable article cache.
- [x] T005 [P] Build the paired harness in `apps/realworld/test/my-articles-trial.test.ts` with fresh Stores, one scoped Query client per run, identical seeds, deterministic service delays and separate baseline and trial mounts. Key traces per `data-model.md` fields `Comparison.revision`, `Comparison.variant`, `Comparison.scenario`, `Comparison.viewer alias`.
- [x] T006 Create the test-only settings variant in `apps/realworld/test/my-articles-trial.tsx` using `QueryClientTag`, a Query-backed live collection and the existing Table. Use a distinct all-pages Query key under `articles` with list scope and viewer, never a feed page key. Seed from the full Loader through `enter` and implement client-only subscription cleanup per `data-model.md` fields `Membership.query key`, `Membership.pages`, `Membership.list scope`, `Membership.viewer`, `Membership.slugs`, `Membership.source order`.
- [x] T007 Instrument the harness in `apps/realworld/test/my-articles-trial.test.ts` per `data-model.md` fields `Comparison.before`, `Comparison.pending`, `Comparison.settled rows`, `Comparison.URLs`, `Comparison.selection`, `Comparison.errors`, `Comparison.service calls`, `Comparison.subscriptions`, `Comparison.authoritative reads`. Run the lifecycle probe and verify the baseline still mounts unchanged.

**Checkpoint:** Proceed only with a working isolated harness and one client. If the candidate cannot meet these conditions, record the blocker, mark unrun scenarios and proceed to the comparison and cleanup.

## Phase 3: User Story 1 - See one consistent article (Priority: P1) MVP

**Goal**: Confirm one article identity across settings, feed and detail after a save (FR-001, FR-002, SC-001).

**Independent Test**: Run paired edit scenarios without deleting anything. Save a title with and without a slug change. Navigate through all three views without reload, then release stale reads and verify each applicable view still shows one current article.

### Tests for User Story 1

- [x] T008 [P] [US1] Add Record Adapter contract tests in `packages/model/src/__tests__/adapter.test.ts` for a missing slot, shared lookup, typed read failure and interruption on disposal. Check that a disposed Store cannot receive a late result.
- [x] T009 [P] [US1] Add paired `edit` scenarios in `apps/realworld/test/my-articles-trial.test.ts` for editor saves, both slug outcomes, delayed list and adapter reads, detail links and feed navigation. Check server render, hydration and a 101-row Loader result. In the trial, compare all-pages keys across viewers and list scopes and against a feed page key. Seed distinct results in the same Query client. Update each entry and assert the others retain their membership and order.
- [x] T010 [US1] Extend the `edit` cases in `apps/realworld/test/my-articles-trial.test.ts` with an acknowledged edit while mounted, all three sorts, changed filter membership, visible select-all, clear, no matches and empty data. Assert row order, uniqueness and selection after each transition. While mounted, select X and Y, change X's slug, then release a stale response. After acknowledgment and again after the late response, assert the selection contains only X's new slug and Y's unchanged slug. Editing an unselected row must not select it.

### Implementation for User Story 1

T011 and T012 passed in the [disposable trial](decision.md#guarded-read-rerun). These marks do not indicate a production fix or adoption.

- [x] T011 [US1] Resolve row values in `apps/realworld/test/my-articles-trial.tsx` from `ArticleRecord` atoms. Exercise `ArticleRecord.find` through the existing `ArticleAdapter` on a miss, handling typed failure and stale completion. Follow `data-model.md` fields `Article.id`, `Article.slug`, `Article.title`, `Article.createdAt`, `Article.favoritesCount`.
- [x] T012 [US1] Connect the trial to existing editor service acknowledgments in `apps/realworld/test/my-articles-trial.tsx`. Replace the old slug in membership and retire its record slot. If selected, replace only that slug in the selection with the returned slug. Preserve unrelated selections and reject older responses without a second field store. Use `data-model.md` fields `Article.slug`, `Membership.slugs`, `Membership.source order`, `Table.selected slug set`.
- [x] T013 [US1] Drive the existing Table from current records in `apps/realworld/test/my-articles-trial.tsx` per `data-model.md` fields `Table.title filter`, `Table.column`, `Table.direction`, `Table.selected slug set`. Reapply the active rules after each emission.
- [x] T014 [US1] Run the focused adapter and paired edit cases from `apps/realworld/test/my-articles-trial.test.ts`. Record both variants, stale or duplicate counts, slot ownership, hydration requests and any regression in `specs/036-evaluate-tanstack-db/decision.md`.

**Checkpoint:** Edit consistency is demonstrated only with zero stale or duplicate entries. This is not an adoption decision.

## Phase 4: User Story 2 - Recover a rejected deletion (Priority: P1)

**Goal**: Verify partial success, retry and viewer isolation (FR-003, FR-004, SC-002).

**Independent Test**: Start with X and Y already saved. Delay both deletes, accept X and refuse Y in either response order. Verify all views before retry. Repeat while changing accounts. No editor save is required.

### Tests for User Story 2

- [x] T015 [P] [US2] Add live membership contract tests in `packages/query/src/__tests__/collection-trial.test.ts` for independent pending removals, partial rollback, stale attempt completion and viewer teardown without cross-client writes.
- [x] T016 [P] [US2] Add paired `delete` cases in `apps/realworld/test/my-articles-trial.test.ts`. Capture actual baseline timing separately. Assert both trial removals while pending, both settlement orders, filter and sort changes, one selected refusal with an identifiable error, hide then clear, authoritative detail and feed results and retry of Y alone.
- [x] T017 [P] [US2] Add account-switch coverage in `apps/realworld/test/identity.test.ts` for A to B, sign-out and return to A. Include pending and refused actions, late completion and direct server denial of another author's delete regardless of navigation.

### Implementation for User Story 2

- [x] T018 [US2] Implement per-row pending visibility and independent `ArticlesApi.delete` calls in `apps/realworld/test/my-articles-trial.tsx` using `data-model.md` fields `Table.pending actions`, `Delete attempt.viewer generation`, `Delete attempt.slug`, `Delete attempt.attempt`, `Delete attempt.pending`. Retain the canonical record while unresolved.
- [x] T019 [US2] Reconcile each matching result in `apps/realworld/test/my-articles-trial.tsx` per `data-model.md` fields `Delete attempt.accepted`, `Delete attempt.refused`, `Delete attempt.typed cause`, `Table.selected slug set`, `Table.title filter`, `Table.column`, `Table.direction`. Invalidate accepted membership and prevent stale fallback. Restore only refusals under current Table rules and clear errors on successful retry.
- [x] T020 [US2] Connect viewer teardown to the existing identity lifecycle in `apps/realworld/test/my-articles-trial.tsx` using `data-model.md` fields `Membership.viewer`, `Delete attempt.viewer generation`, `Table.pending actions`, `Table.selected slug set`. Detach observers, clear local errors and ignore earlier generations even after returning to A.
- [x] T021 [US2] Run the package, identity and paired delete scenarios. Exercise the account-switch sequence against both mounted variants in `apps/realworld/test/my-articles-trial.test.ts`. Record pending, settled, retry and isolation results in `specs/036-evaluate-tanstack-db/decision.md`.

**Checkpoint:** Exactly Y returns on refusal. No selection, error, observer or late action crosses accounts.

## Phase 5: User Story 3 - Decide whether to adopt (Priority: P2)

**Goal**: Determine whether maintaining My articles actually requires less work (FR-005, SC-003).

**Independent Test**: Review the comparison without running the app. A missing result, a competing record owner, a regression or equivalent replacement work must each independently force retention of phase 3.

### Tests for User Story 3

- [x] T022 [P] [US3] Add trace assertions in `packages/query/src/__tests__/collection-trial.test.ts` that detect duplicate client ownership and leaked subscriptions. Verify a deliberately duplicated observer fails the check.
- [x] T023 [P] [US3] Add paired trace completeness checks in `apps/realworld/test/my-articles-trial.test.ts` for matching seeds, scenarios, viewer aliases, service calls and authoritative outcomes. Confirm a missing variant cannot count as a pass.

### Implementation for User Story 3

- [x] T024 [US3] Pair expectations, observations, test references, versions and blockers in `specs/036-evaluate-tanstack-db/decision.md` by `data-model.md` fields `Comparison.revision`, `Comparison.variant`, `Comparison.scenario`, `Comparison.viewer alias`. Trace every read, edit, rollback and disposal to its owner.
- [x] T025 [US3] Compare `apps/realworld/app/(guarded)/settings/_my-articles.tsx` with `apps/realworld/test/my-articles-trial.tsx` in `specs/036-evaluate-tanstack-db/decision.md`. Map `data-model.md` fields `Comparison.removed`, `Comparison.retained`, `Comparison.added` to code and tests. Include stale guards, invalidation, rollback and observer cleanup costs.
- [x] T026 [US3] Apply the negative controls from the independent test to `specs/036-evaluate-tanstack-db/decision.md`. Recommend adoption only with complete passing evidence, one Identity Map, no regression and at least one recurring task eliminated without equivalent replacement. Otherwise retain phase 3 and state why.

**Checkpoint:** A reviewer can reproduce the recommendation from one comparison. Neither outcome changes production behavior.

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T027 Execute the full available verification sequence in `specs/036-evaluate-tanstack-db/quickstart.md`, including Query, model, Table and realworld tests, type checks and `pnpm --filter realworld check`. Save sanitized evidence, trial diff and skipped or failed checks in `specs/036-evaluate-tanstack-db/decision.md`.
- [x] T028 Remove temporary trial wiring and dev dependencies from the disposable workspace, including deltas in `packages/query/package.json`, `apps/realworld/package.json` and `pnpm-lock.yaml`. Repeat baseline checks. Confirm the settings Page, public API and server Migrations are unchanged.
- [x] T029 Audit `specs/036-evaluate-tanstack-db/decision.md` against `specs/036-evaluate-tanstack-db/contracts/interface.md`. Confirm links remain usable after cleanup and include all blockers in the final recommendation. Do not roll out the collection.

## Dependencies & Execution Order

**Graph:** Setup → Foundation → US1 and US2 evidence → US3 comparison → Polish. US2 reuses the record-backed Table from T011 and T013, not an edit result. Its fixture starts with saved rows. T024 consumes T014 and T021 or explicit blocked entries. If the candidate cannot run, skip dependent implementation, explain the missing evidence and retain phase 3.

Confirm failing tests before each implementation. Serialize edits to shared test files, the trial variant and the decision record. No dependency on Phase 9 or 10.1 to 10.4.

## Parallel Example: User Story 1

After T007, write T008 (adapter) and T009 (Conduit edits) concurrently. T010 follows T009.

## Parallel Example: User Story 2

With the shared Table available, write T015 (Query), T016 (mixed results) and T017 (identity) in separate files. Join before T018.

## Parallel Example: User Story 3

Run T022 (ownership controls) alongside T023 (paired trace checks). Use both results in T024.

## Implementation Strategy

**MVP first:** Complete phases 1 to 3. Demonstrate edit consistency without changing feed or detail implementations.

**Incremental delivery:** Add partial refusal, retry and isolation checks, then compare responsibilities and restore the baseline. A working demonstration alone is not evidence of less maintenance.
