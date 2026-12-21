# Tasks: Loading pages during browser navigation

**Input**: `specs/001-navigation-loading-pages/` on `effect-4`. Use [spec](spec.md), [plan](plan.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md).

Paths start at the repository root. Model citations use the State row and field wording. Within each phase run only the indicated [P] groups together. Write tests first, confirm the new case fails for the intended reason and rerun after implementation.

## Phase 1: Setup

- [x] T001 Build workspace dependencies and baseline the router, route generator and Conduit suites with `specs/001-navigation-loading-pages/quickstart.md`. Record existing failures separately.

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T002 [P] Add controllable Loader completions, paint scheduling and history snapshots to `packages/router/src/__tests__/navigation.test.ts` without real sleeps.
- [x] T003 [P] Extend `apps/realworld/test/feed.test.ts` with per-request hold, release and failure controls for the first Global Feed and tag requests. Restore mocks after each visit.
- [x] T004 Add a router-local visit record and separate the committed snapshot from staged state in `packages/router/src/history.ts` per `data-model.md` (`Visit.Unique record identity`, `Visit.mode`, `Visit.href`, `Visit.current redirect hop`, `Visit.fiber`, `Committed Page.Match`, `Committed Page.PageCode`, `Committed Page.active wrapper chain`, `Committed Page.Loader results`). Preserve existing navigation tests before starting stories.

## Phase 3: User Story 1 - Know that the feed is loading (Priority: P1)

**Goal**: Show the nearest destination Loading page while keeping the shared header usable (FR-001, FR-002, FR-005).

**Independent Test**: From an article, delay Home, tag, Back and Forward for two seconds each. Check the same header node and usable links, exactly one applicable Loading page, then the correct feed (SC-001).

### Tests for User Story 1

- [x] T005 [P] [US1] Test eager and lazy wrapper order, parent inheritance and a deeper Loading page in `packages/ui-vite/src/__tests__/routes.test.ts`.
- [x] T006 [P] [US1] Test mount and hydration, immediate and no-fallback visits, hover, declared Loaders not read by the Page and unchanged navigation promise timing in `packages/router/src/__tests__/navigation.test.ts`.
- [x] T007 [P] [US1] Exercise all four delayed visits and assert header identity, keyboard navigation, one primary load and final content in `apps/realworld/test/feed.test.ts`.
- [x] T008 [P] [US1] Check signed-out Settings, redirect and absence without private content in `apps/realworld/test/auth.test.ts`; check Slot retention in `packages/router/src/__tests__/intercept.test.ts`.

### Implementation for User Story 1

- [x] T009 [US1] Extend PageCode and service inference in `packages/router/src/resolve.ts` with optional wrapper descriptors and a matched-code notification before each hop's Loader wait. Follow `data-model.md` (`Wrapper chain.Ordered module identities`, `Wrapper chain.relevant params`, `Wrapper chain.layout services`). Keep handwritten Pages and server resolution compatible.
- [x] T010 [US1] Generate the descriptors and child render functions from existing wraps in `packages/ui-vite/src/routes.ts` per `data-model.md` (`Wrapper chain.Slot values`, `Wrapper chain.Loading page positions`). Keep layout guards distinct from Page reads without changing server deferral.
- [x] T011 [US1] Install a reactive child under the compatible layout prefix on initial mount and hydration in `packages/router/src/history.ts`. Schedule the pending suffix and commit the resolved Page using `data-model.md` (`Visit.scheduled paint`, `Committed Page.active wrapper chain`). Preserve native links, guarded layout checks and preview behavior.

**Checkpoint**: Run T005–T008. Confirm `apps/realworld/app/(home)/loading.tsx` works for both destinations without a document request.

## Phase 4: User Story 2 - Change destination while waiting (Priority: P1)

**Goal**: Only the current visit can publish (FR-004).

**Independent Test**: Interrupt with Back, another link and A/B/A. Complete the abandoned request with success and failure both before and after the winner. Compare the visible Page, pending state, URL, history and scroll (SC-003).

### Tests for User Story 2

- [x] T012 [P] [US2] Cover stale redirects, same-address pops, disposal, pending push counts, rewrite and scroll restoration in `packages/router/src/__tests__/navigation.test.ts`.
- [x] T013 [P] [US2] Test abandoned in-flight reads, prior restoration and unused prefetch adoption in `packages/router/src/__tests__/loader.test.ts`.
- [x] T014 [P] [US2] Run the full interruption matrix with late success and failure in `apps/realworld/test/feed.test.ts`. Assert no stale error, title, loading dismissal or history mutation.

### Implementation for User Story 2

- [x] T015 [US2] Isolate owned reads and cleanup in `packages/router/src/loader.ts` and failure replay writes in `packages/router/src/resolve.ts` per `data-model.md` (`Loader read.Loader key`, `Loader read.pathname`, `Loader read.visit owner`, `Loader read.Held result`, `Loader read.prior committed value`, `Loader read.optional unused prefetch`).
- [x] T016 [US2] Reserve and finalize pending history entries in `packages/router/src/history.ts` per `data-model.md` (`Visit.optional reserved key`, `Visit.mode`, `Committed Page.visible address`, `Committed Page.rewrite target`, `Committed Page.history key`, `Committed Page.scroll`). Restore the article on Back even before Home settles.
- [x] T017 [US2] Invalidate before interruption and check ownership at paint, mount, redirect, error, scroll, cleanup and disposal in `packages/router/src/history.ts` per `data-model.md` (`Visit.Unique record identity`, `Visit.current redirect hop`, `Visit.scheduled paint`).

**Checkpoint**: Run T012–T014 and repeat US1. Do not release pending navigation until both P1 stories pass.

## Phase 5: User Story 3 - Recover from a failed visit (Priority: P2)

**Goal**: Replace pending content with the Error page and retry the same destination (FR-003, FR-005).

**Independent Test**: Fail Home and tag visits separately. Navigate away from one failure, then repeat and use Try again once. Expect the requested feed without reload or extra history (SC-002, SC-004).

### Tests for User Story 3

- [x] T018 [P] [US3] Verify typed failure replay, retry target and control-flow exclusions in `packages/router/src/__tests__/boundary.test.ts`.
- [x] T019 [P] [US3] Test both primary failures, successful retry, navigation away and unchanged optional tag and pagination recovery in `apps/realworld/test/feed.test.ts`.

### Implementation for User Story 3

- [x] T020 [US3] Route Retry through a fresh replace visit in `packages/router/src/history.ts` and preserve typed control in `packages/router/src/boundary.ts` per `data-model.md` (`Visit.mode`, `Visit.href`, `Committed Page.rewrite target`).
- [x] T021 [US3] Replay only the first primary browser Loader failure inside the destination error scope in `apps/realworld/app/(home)/page.tsx` and `apps/realworld/app/(home)/tag/[tag]/page.tsx` per `data-model.md` (`Loader read.Held result`). Preserve inline handling in `apps/realworld/app/_feed.tsx` and `apps/realworld/app/_home.tsx` for subsequent or optional reads and document loads.
- [x] T022 [US3] Add `apps/realworld/app/(home)/error.tsx` using ErrorProps and its retry Effect. Bind recovery to `data-model.md` (`Visit.href`) without rendering raw failure details.

**Checkpoint**: Run T018–T019 and interrupt a retry with a newer link.

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T023 Update `apps/docs/content/docs/routing.mdx` with realworld `<include>` samples only. Align `README.md` tables and `CONTEXT.md`. Run `pnpm --filter docs generate:api` rather than editing generated output.
- [x] T024 Run all focused and release checks in `specs/001-navigation-loading-pages/quickstart.md` for router, ui-vite, realworld and docs. Report failures and skipped checks.
- [x] T025 Only after all checks pass, close 5.1 and correct the 2.1 limitation in `ROADMAP.md`.

## Dependencies & Execution Order

Setup → foundation → US1 → US2 → US3 → polish. US2 exercises US1's pending render. US3 uses the current visit and history rules. Within each story complete tests before implementation, then follow ID order. No external feature prerequisite. Serialize edits to `packages/router/src/history.ts` and the routing guide with 002.

## Parallel Example: User Story 1

T005, T006, T007 and T008 use separate suites after T004.

## Parallel Example: User Story 2

T012, T013 and T014 can cover history, Loader ownership and Conduit together after US1.

## Parallel Example: User Story 3

T018 and T019 can cover the router contract and feed recovery together after US2.

## Implementation Strategy

**MVP**: Demonstrate US1 after Phase 3. Include US2 before shipping. Add US3 next, repeat earlier independent tests and finish the release checks.
