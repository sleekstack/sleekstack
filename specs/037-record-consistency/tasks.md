---
description: 'Completed production record consistency work'
---

# Tasks: Record consistency after a write

**Input**: Design documents in `specs/037-record-consistency/`.
**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md) and [contract](contracts/interface.md).
**Tests**: [Focused commands](quickstart.md) and [prior results](acceptance.md).
**Organization**: Retrospective. Checked items describe completed work, not a new implementation request.

## Format: `[ID] [P?] [Story] Description`

`[P]` identifies independent tasks. Source paths start at the repository root.

## Phase 1: Setup

- [x] T001 Trace the delayed find and list reproductions in `specs/036-evaluate-tanstack-db/decision.md` to the production ingestion paths.

## Phase 2: Foundational

- [x] T002 Confirm state replacement in `packages/model/src/registry.ts` and `packages/model/src/record.ts` and distinguish it from list timing in `apps/realworld/modules/articles/application/record.ts` per `data-model.md` (`Slot.value`, `Order.pushed`, `Order.slugs`).

## Phase 3: User Story 1 - Keep the saved record (P1, MVP)

**Goal**: Prevent obsolete or misdirected successes from reaching readers.
**Independent Test**: Hold adapter replies through push and eviction. Check both completion orders and typed failures.

### Tests

- [x] T003 [US1] Add six regressions in `packages/model/src/__tests__/adapter.test.ts` and run the focused suite before the fix. Four initially failed.

### Implementation

- [x] T004 [US1] Guard sharing, decoded ingestion and request cleanup in `packages/model/src/adapter.ts` per `data-model.md` (`Slot.value`, `Call.snapshot`, `Call.result`, `Record.id`). Keep Store scope and typed failures.
- [x] T005 [P] [US1] Document interruption and caller responsibilities in `packages/model/README.md` and `packages/model/src/record.ts`.
- [x] T006 [P] [US1] Recheck interruption, zero stale emissions, replacement cleanup, failures and disposal in `packages/model/src/__tests__/adapter.test.ts` and run the Model tests.

**Checkpoint**: 28 Model tests passed.

## Phase 4: User Story 2 - Keep the new article address (P1)

**Goal**: Protect both slugs from older reads without discarding unrelated records.
**Independent Test**: Release a delayed list and finds after an edit or rename. Enter a pre-rename Loader result after the save.

### Tests

- [x] T007 [P] [US2] Cover edit and rename with gated lists and finds in `apps/realworld/test/article-consistency.test.ts`.
- [x] T008 [P] [US2] Cover late prefetch entry with old, new and unrelated slugs in `apps/realworld/test/records.test.ts`.

### Implementation

- [x] T009 [US2] Acknowledge both slugs together, retire the previous id on change and keep per-row load checks in `apps/realworld/modules/articles/application/record.ts` per `data-model.md` (`Article.slug`, `Order.acked`, `Load.startedAt`, `Order.pushed`, `Order.slugs`).
- [x] T010 [US2] Pass the previous slug on update in `apps/realworld/app/(guarded)/editor/_editor.tsx` and verify rename in `apps/realworld/test/article.test.ts`.

**Checkpoint**: Only the saved record survives across both slugs. Later loads can reuse the old slug.

## Phase 5: User Story 3 - Keep only confirmed deletions (P1)

**Goal**: Retire each accepted deletion without changing refused records.
**Independent Test**: Delete one article, refuse another and enter a delayed Loader result.

### Tests

- [x] T011 [P] [US3] Exercise delete against earlier lists and finds in `apps/realworld/test/article-consistency.test.ts`.
- [x] T012 [P] [US3] Check mixed deletion outcomes before and after late entry in `apps/realworld/test/records.test.ts`.

### Implementation

- [x] T013 [US3] Reuse retirement for `pushDeleted` in `apps/realworld/modules/articles/application/record.ts` and export it from `apps/realworld/modules/articles/index.ts` per `data-model.md` (`Article.slug`, `Order.acked`).
- [x] T014 [P] [US3] Apply retirement after owner deletion in `apps/realworld/app/article/[slug]/page.tsx` and check `apps/realworld/test/article.test.ts`.
- [x] T015 [P] [US3] Apply retirement per successful Settings deletion in `apps/realworld/app/(guarded)/settings/_my-articles.tsx` and verify refused selection and error in `apps/realworld/test/my-articles.test.ts`.

**Checkpoint**: Older reads cannot restore a confirmed deletion. Refused rows remain selected.

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T016 Map the Model and four focused Conduit suite results to the success criteria in `specs/037-record-consistency/acceptance.md` and record commands in `specs/037-record-consistency/quickstart.md`.

## Dependencies & Execution Order

T001 → T002 → US1 → US2 → US3 → T016. Both app stories need US1 for delayed finds. US3 reuses the retirement helper from T009. Keep changes to shared files sequential. Each story starts with its regression cases.

### Parallel opportunities

- US1: T005 and T006 after T004.
- US2: T007 and T008 before T009.
- US3: T011 and T012 before T013, then T014 and T015.

## Implementation Strategy

Start with the Model guard as the smallest independently testable fix. Add article timing for edits and renames, then apply retirement to confirmed deletions. Verify each path separately before comparing the combined focused results. The Model guard alone cannot order a list push.
