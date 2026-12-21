# Tasks: Count and display article views

**Input**: `specs/007-count-article-views/` on `effect-4`, 2026-12-13.

**Prerequisites**: [Plan](plan.md), [specification](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md) and [verification guide](quickstart.md).

**Tests**: Constitution 1.0.0 requires package and realworld coverage. Write each story’s tests first. Confirm the new behavior fails before implementation; existing regression cases can already pass.

## Format and path conventions

Paths are repository-relative. [P] marks independent work within the same test group. [USn] identifies a story. Field citations use the exact entity labels in the local model, including spaces.

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 Run the frozen install in `specs/007-count-article-views/quickstart.md` on Node 22 with pnpm 11.1.3. Run the original direct-response case in `apps/realworld/test/views.test.ts` with its isolated SQLite database. Preserve Migration 0003.

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T002 Prepare A and B with distinct bodies, ids and totals, id-based Db checks, bounded waits, a query trace and gates after selection and before the write in `apps/realworld/test/views.test.ts`. Never open a Page to measure its total.
- [x] T003 Reject empty slugs, negative or fractional totals, nonpositive or fractional ids and extra increment fields (amount, total, reader identity) before service calls. Test zero totals, valid and malformed nested Article data, unchanged public Article Schema and snapshot decoding in `apps/realworld/test/articles.test.ts`.
- [x] T004 Define shared reading and increment Schemas in `apps/realworld/modules/articles/domain/model.ts` and re-export through `apps/realworld/modules/articles/index.ts`. Wrap the existing Article Schema without changing it or the Article Record Type. See `data-model.md` `Reading request.slug`, `data-model.md` `Reading snapshot.article`, `data-model.md` `Reading snapshot.id`, `data-model.md` `Reading snapshot.views`, `data-model.md` `Increment.id`.

**Checkpoint**: Complete the foundation before starting any story. Run the affected baseline tests and distinguish existing failures from new failures.

## Phase 3: User Story 1 - Read the count on a full article (Priority: P1)

**Goal**: FR-001, FR-002, FR-004–006: Display a recorded count and count each successful full article opening once.

**Independent Test**: Start at 12. Request the article signed out, release the write and verify 13. Hydrate that response without another write. A signed-in Global Feed click adds one and a favorite adds none.

### Tests for User Story 1

- [x] T005 [P] [US1] Test successful direct registration, duplicate keys, double release, late registration after disposal, no scope, aborts, redirects, failures, not-found and incomplete shells in `packages/router/src/__tests__/router.test.ts`.
- [x] T006 [P] [US1] Assert one dispatch despite duplicate registration, double release and rerenders on the winning mount. Assert zero on hydration, stale completion and registration after disposal in `packages/router/src/__tests__/navigation.test.ts`.
- [x] T007 [P] [US1] Check request context, queue timing and failed After-work isolation in `packages/start/src/__tests__/start.test.ts`.
- [x] T008 [P] [US1] Replace simulated view-flag calls with direct responses in `apps/realworld/test/views.test.ts`. Check zero, malformed RPCs, two concurrent opens in the same Session (+2 target, +0 control), and deletion during a gated write. Trace one SQL statement for content, id and count. Pause after selecting A, reassign its slug to B before render and verify A’s body, count and +1 by id, B +0. Delete A before dispatch in a separate trial: B +0. Reopen to read and count B. Independently delay and fail writes; assert readable content before release and no retry. In an isolated RPC test, two valid direct calls without a render can add two; missing or unpublished ids add zero.
- [x] T009 [P] [US1] Check labeled HTML, hydration without counting RPC, prepared and unprepared full navigation, favorites, failed and abandoned full opens, and readable content on rejected recordView dispatch in `apps/realworld/test/article.test.ts`. Prepare A, reassign its slug to B before opening and assert one fresh readArticle, B’s content and count, B +1 and A +0. Repeat with late preparation and with no replacement (not-found, zero writes).
- [x] T010 [P] [US1] Assert unchanged REST responses and absence of counting identities in `apps/realworld/test/rest.test.ts`.

### Implementation for User Story 1

- [x] T011 [US1] Implement and export typed onPageShown in `packages/router/src/resolve.ts` and `packages/router/src/index.ts`. Capture lazy work with its services. Replace duplicate keys within one opening, seal the scope before dispatch and ignore further releases or registrations. Never deduplicate across openings or by reader. See `data-model.md` `Opening.registration`.
- [x] T012 [US1] Release successful direct GET registrations in `packages/router/src/server.ts` before After-work drains. Discard failed, speculative, interrupted and control-flow results. If 002 defers article content, require successful boundary completion, never shell status. See `data-model.md` `Opening.registration`.
- [x] T013 [US1] Release browser work after the winning destination mount in `packages/router/src/history.ts`. Exclude hydration, pending content and superseded renders. Isolate dispatch failure from reading. See `data-model.md` `Opening.registration`.
- [x] T014 [US1] In `apps/realworld/modules/articles/services/articles.ts` select the published row by slug once. Project viewer-aware Article content, stable id and count in one SQL statement. Preserve totals and update only the captured published id atomically on both Dialects. See `data-model.md` `Article row.id`, `data-model.md` `Article row.slug`, `data-model.md` `Article row.views`, `data-model.md` `Reading request.slug`, `data-model.md` `Reading snapshot.article`, `data-model.md` `Reading snapshot.id`, `data-model.md` `Reading snapshot.views`, `data-model.md` `Increment.id`.
- [x] T015 [US1] Make get read-only and add decoded readArticle and recordView methods in `apps/realworld/server/articles-api.rpc.ts` using the viewer wrapper, typed NotFound and after. Accept only `data-model.md` `Increment.id` for recordView. Schedule one unit per valid call without reader data or retries. Never block reading on the write. Regenerate RPC declarations with Vite. See `data-model.md` `Reading request.slug`, `data-model.md` `Reading snapshot.article`, `data-model.md` `Reading snapshot.id`, `data-model.md` `Reading snapshot.views`.
- [x] T016 [US1] Remove the view flag from the shared article Loader and add a distinct reading Loader in `apps/realworld/modules/shared/loaders.ts`. Call readArticle once per opening, bypass prepared and prior results, and isolate the nested Article from late slug-keyed updates. Reuse serialized data only for hydration of that opening. Map NotFound without fallback or increment. See `data-model.md` `Reading request.slug`, `data-model.md` `Reading snapshot.article`, `data-model.md` `Reading snapshot.id`, `data-model.md` `Reading snapshot.views`.
- [x] T017 [US1] Create `apps/realworld/app/_article-views.tsx` to display the snapshot and register article:<id> only with successful content. Replace the ordinary article read on `apps/realworld/app/article/[slug]/page.tsx`. Render the nested Article and pass the same snapshot to the Component for its label and captured increment id. See `data-model.md` `Reading snapshot.article`, `data-model.md` `Reading snapshot.views`, `data-model.md` `Reading snapshot.id`, `data-model.md` `Opening.registration`.

**Checkpoint**: Verify the direct portion of SC-001, favorite and hydration exclusions, concurrency and failure cases in SC-002–004.

## Phase 4: User Story 2 - Count the open, not the hover (Priority: P1)

**Goal**: FR-001–004: Count the displayed modal rather than its preparation or dismissal.

**Independent Test**: Hover ten times across two articles. Open only the second with 13 views. Expect its label and then 14 in Db. Back adds nothing. Reopen and reload each add one.

### Tests for User Story 2

- [x] T018 [P] [US2] Test retained content, intercept registration, aborted mount and independent reopen scopes in `packages/router/src/__tests__/intercept.test.ts`.
- [x] T019 [P] [US2] Exercise ten hovers over two links, prepared and unprepared modal opens (including Views: 0), duplicate registration, interrupted mount, late completion after Back, close, reopen and reload with a control article in `apps/realworld/test/feed.test.ts`. Verify no snapshot RPC during hover, no write on hover, interruption or close, and one dispatch per committed opening. Check modal readability during delayed and failed writes. Repeat T009’s reassignment, late preparation and missing-target cases on the modal, including a fresh read on reopen.
- [x] T020 [P] [US2] Check the combined direct and modal 12 → 13 → 14 sequence by id using the isolated database in `apps/realworld/test/views.test.ts`.

### Implementation for User Story 2

- [x] T021 [US2] Scope browser registration to the intercepted destination, not the retained feed, in `packages/router/src/history.ts`. Dispose pending work on Back and allocate a fresh scope on reopen. See `data-model.md` `Opening.registration`.
- [x] T022 [US2] Keep snapshot work out of articleLoaders in `apps/realworld/modules/shared/loaders.ts` and the preview targets in `apps/realworld/app/_links.ts`. Replace the modal’s ordinary article read in `apps/realworld/app/(guarded)/feed/@modal/(..)article/[slug]/page.tsx` with the opening-scoped Loader. Render the nested Article and pass that snapshot to the shared count Component. See `data-model.md` `Reading snapshot.article`, `data-model.md` `Reading snapshot.id`, `data-model.md` `Reading snapshot.views`.

**Checkpoint**: Verify the two-surface sequence, hover exclusions and independent reopen and reload deltas.

## Phase 5: User Story 3 - Edit without adding views (Priority: P2)

**Goal**: FR-003–005: Keep direct editor visits and Edit Article navigation read-only for counting.

**Independent Test**: As the author open the editor directly, then separately follow Edit Article after a counted visit. Rename the article. Its id-based total must not change during either edit.

### Tests for User Story 3

- [x] T023 [P] [US3] Test a navigation with no reading registration after a committed Page in `packages/router/src/__tests__/navigation.test.ts`. Assert no prior work is replayed.
- [x] T024 [P] [US3] Test direct editor access and title changes against the same Db row in `apps/realworld/test/views.test.ts`.
- [x] T025 [P] [US3] Follow Edit Article and assert unchanged editor Article data and no readArticle or recordView RPC during preparation or editing in `apps/realworld/test/article.test.ts`.

### Implementation for User Story 3

- [x] T026 [US3] Keep editLoaders on the read-only article path with signedIn, editable and savedDraft in `apps/realworld/modules/shared/loaders.ts`. Bind the Edit Article link only to that list in `apps/realworld/app/article/[slug]/page.tsx`. Keep the editor on get with the unchanged Article Schema. Remove obsolete counting comments.

**Checkpoint**: Verify both editor exclusions from SC-002, including a changed slug.

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T027 Update `apps/docs/content/docs/server.mdx` using only realworld `<include>` samples, starting with `apps/realworld/server/articles-api.rpc.ts`. Explain that the count records committed increments, not human reading or unique readers. Document independent public RPC calls, replay and failure limits. Document the retired view flag and replacements in `apps/docs/content/docs/upgrading.mdx`. Update `packages/start/README.md` and `packages/router/src/index.ts` API comments.
- [x] T028 Update the relevant tables in `README.md`, `apps/realworld/README.md` and `packages/router/README.md`. Review API comments against the contract and run `pnpm --filter docs generate:api`. Never edit generated output by hand.
- [x] T029 Run every command and acceptance case in `specs/007-count-article-views/quickstart.md`, including the affected `AGENTS.md` checks. Run `apps/realworld/test/architecture.test.ts` with the app suite; add boundary coverage if imports cross a new boundary. Report failures and skips separately.
- [x] T030 Only after all checks and SC-001 through SC-004 pass, mark 5.7 complete in `ROADMAP.md` and correct its original 2.14 limitation without removing unrelated limitations.

### Scoped verification and handoff

- T001: Original SQLite response test passed on Node 22.20.0 and pnpm 11.1.3. Migration 0003 is unchanged. Frozen install not rerun in this session.
- T027: Updated the Server and Upgrading guides and the public `onPageShown` export and documentation. The Start README remains with the shared documentation work.
- T028–T030: Shared README tables, generated API pages, full verification and roadmap edits remain outside this change. The guide include check found `routing.mdx` still references `article/[slug]/loading.tsx` instead of `article/[slug]/stream/loading.tsx`.

## Dependencies & Execution Order

Setup → Foundation → story work → Polish. All three stories must pass before Phase 6. Foundation → US1 → US2 and US3. Serialize changes in shared Loader and test files. Reuse 001 if available; check 002 for deferred content and coordinate 006 intercept changes. None is a required dependency.

Within each story, finish the test group before the implementation tasks. Follow ID order for shared files. Rebuild changed workspace packages before testing consumers.

## Parallel Example: User Story 1

Run T005, T006, T007, T008, T009, T010 in parallel on separate test files. Join their results before starting T011.

## Parallel Example: User Story 2

Run T018, T019, T020 in parallel on separate test files. Join their results before starting T021.

## Parallel Example: User Story 3

Run T023, T024, T025 in parallel on separate test files. Join their results before starting T026.

## Implementation Strategy

**MVP first**: Finish Phases 1–3. Demonstrate a readable full Page during a blocked write, then verify one direct increment and no extra increment on hydration.

**Incremental delivery**: Verify US2 and US3 separately with fresh test data, rerun earlier checkpoints after each integration, then apply the release checks.
