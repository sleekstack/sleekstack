# Tasks: Table header and cell Components

**Input**: `specs/008-table-cell-components/` on `effect-4`, 2026-12-13.

**Prerequisites**: [Plan](plan.md), [specification](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md) and [verification guide](quickstart.md).

**Tests**: Constitution 1.0.0 requires package and realworld coverage. Write each story’s tests first. Confirm the new behavior fails before implementation; existing regression cases can already pass.

## Format and path conventions

Paths are repository-relative. [P] marks independent work within the same test group. [USn] identifies a story. Field citations use the exact entity labels in the local model, including spaces.

All new Settings and authorization cases for T003, T005, T006, T010 and T014 live in `apps/realworld/test/my-articles.test.ts` to keep the parallel suites independent.

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 Run the frozen install in `specs/008-table-cell-components/quickstart.md` on Node 22 with pnpm 11.1.3. Run the current Settings cases in `apps/realworld/test/article.test.ts` and verify TanStack v9 ownership in `packages/table/src/table.ts`.

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T002 Prepare reusable function-only rows, a raw HTML row assertion before parsing, and a hydration identity probe in `packages/table/src/__tests__/table.test.tsx`.
- [x] T003 Capture the pre-change function-only sort, filter and selection trace before T007. Prepare two articles for SC-001 and Alpha, Alpine and Beta with distinct dates, favorites and slugs and a reusable Settings response and hydration comparison in `apps/realworld/test/article.test.ts`. Keep `apps/realworld/app/(guarded)/settings/page.tsx` as the Loader entry.

**Checkpoint**: Complete the foundation before starting any story. Run the affected baseline tests and distinguish existing failures from new failures.

## Phase 3: User Story 1 - Read a stable article table (Priority: P1)

**Goal**: FR-001–002: Place Title Components inside native cells without changing the table structure.

**Independent Test**: Open Settings with two articles. Compare raw rows, parsed cells and hydrated node identities. Follow both links separately and verify the corresponding slugs.

### Tests for User Story 1

- [x] T004 [P] [US1] Render a mixed table and test direct cell counts, no extra hosts, stable controls and hydration without repair in `packages/table/src/__tests__/table.test.tsx`.
- [x] T005 [P] [US1] Compare raw HTML, parsed and hydrated headings, four cells per row, links, dates, counts and control identity. Follow both links independently before and after hydration in `apps/realworld/test/article.test.ts`.
- [x] T006 [P] [US1] Check signed-out Settings denial, authenticated ownership and refusal of a second account’s delete in `apps/realworld/test/auth.test.ts`.

### Implementation for User Story 1

- [x] T007 [US1] Keep the native keyed th in the called header helper and mount local TitleHeader inside it in `apps/realworld/app/(guarded)/settings/_my-articles.tsx`. Pass current label, direction and onSort; set aria-sort on the cell. See `data-model.md` `Column.id`, `data-model.md` `Column.label`, `data-model.md` `Header content.label`, `data-model.md` `Header content.direction`, `data-model.md` `Header content.onSort`.
- [x] T008 [US1] Add local TitleLink inside the native td in `apps/realworld/app/(guarded)/settings/_my-articles.tsx`. Use the existing router Link, route table and article Loaders. Bind all cells to the same row and keep the checkbox in the leading cell. See `data-model.md` `Article row.slug`, `data-model.md` `Article row.title`, `data-model.md` `Article row.createdAt`, `data-model.md` `Article row.favoritesCount`, `data-model.md` `Title content.slug`, `data-model.md` `Title content.title`.

**Checkpoint**: Verify SC-001 in package and Settings tests, including no duplicate link or misplaced control.

## Phase 4: User Story 2 - Sort without losing selection (Priority: P1)

**Goal**: FR-003–004: Preserve selection across sorting, filtering and partial deletion.

**Independent Test**: Select Alpha among Alpha, Alpine and Beta. Verify all six sorts. Reset, filter Al, select all and clear. Only Alpha and Alpine remain selected. Refuse one delete and check its error.

### Tests for User Story 2

- [x] T009 [P] [US2] Test all direction changes, current props, equal titles with distinct ids and filtered select-all in `packages/table/src/__tests__/table.test.tsx`.
- [x] T010 [P] [US2] Check tuples, aria-sort and selected slugs after all six sorts, including equal titles. Filter Al, select all, clear and assert only Alpha and Alpine selected. Check zero matches preserve hidden selection, then clear, delete both and retain only the refused row’s selection and typed error in `apps/realworld/test/article.test.ts`.

### Implementation for User Story 2

- [x] T011 [US2] Wire current TanStack accessors, sort handlers and filter state to the mixed table in `apps/realworld/app/(guarded)/settings/_my-articles.tsx`. Derive direction each render and retain slug-based getRowId and row keys. See `data-model.md` `Column.id`, `data-model.md` `Column.accessor`, `data-model.md` `Column.sort function`, `data-model.md` `Header content.direction`, `data-model.md` `Article row.slug`, `data-model.md` `Article row.createdAt`, `data-model.md` `Article row.favoritesCount`.
- [x] T012 [US2] Bind select-all to visible rows and prevent empty selection changes in `apps/realworld/app/(guarded)/settings/_my-articles.tsx`. Preserve Effect.partition, server authorization, removal of successful slugs and typed errors for refused rows. See `data-model.md` `Article row.slug`, `data-model.md` `Article row.title`.

**Checkpoint**: Verify SC-002 and SC-003 including equal titles and zero matches.

## Phase 5: User Story 3 - Keep existing columns working (Priority: P2)

**Goal**: FR-005: Retain called functions alongside Components without a new renderer API.

**Independent Test**: Run identical Favorites and Published sorts, title filtering and selection on function-only and mixed tables. Compare order, direction, values and selected slugs.

### Tests for User Story 3

- [x] T013 [P] [US3] Compare values, order, directions and selected slugs after each of six sorts, filtering, visible select-all and clearing for the two renderer modes in `packages/table/src/__tests__/table.test.tsx`, including function-only headers and cells.
- [x] T014 [P] [US3] Assert the same trace against My articles in `apps/realworld/test/article.test.ts` using the T003 function-only trace as the expected result.

### Implementation for User Story 3

- [x] T015 [US3] Keep Published and Favorites in called native-cell helpers in `apps/realworld/app/(guarded)/settings/_my-articles.tsx` with existing date formatting and count conversion. Preserve original column definitions and explicit JSX for Title without function detection. See `data-model.md` `Column.id`, `data-model.md` `Column.label`, `data-model.md` `Column.accessor`, `data-model.md` `Article row.createdAt`, `data-model.md` `Article row.favoritesCount`.
- [x] T016 [US3] Run compatibility tests against the unchanged useTable binding in `packages/table/src/table.ts` and exports in `packages/table/src/index.ts`. Check subscription cleanup and stable table identity.

**Checkpoint**: Verify SC-004 with equal outcomes and no production mode switch.

## Phase 6: Polish & Cross-Cutting Concerns

T001: The frozen install passed centrally. All three existing My articles cases passed on Node 22.20.0 with pnpm 11.1.3. Both the app and package use `@tanstack/table-core` 9.3.1. TanStack owns the row models and state; `useTable` retains one instance and manages its subscription.

- [x] T017 Update `apps/docs/content/docs/table.mdx` using only realworld `<include>` samples, starting with `apps/realworld/app/(guarded)/settings/_my-articles.tsx`. Clarify the restriction on direct row children and confirm the existing API comments in `packages/table/src/table.ts` remain accurate.
- [x] T018 Update the relevant tables in `README.md`, `apps/realworld/README.md` and `packages/table/README.md`. Review API comments against the contract. Run `pnpm --filter docs generate:api`. Never edit generated output by hand.
- [x] T019 Run every command and acceptance case in `specs/008-table-cell-components/quickstart.md`, including the affected `AGENTS.md` checks. Run `apps/realworld/test/architecture.test.ts` with the app suite; add boundary coverage if imports cross a new boundary. Report failures and skips separately.
- [x] T020 Only after all checks and SC-001 through SC-004 pass, mark 5.8 complete in `ROADMAP.md` and correct its original 3.3 limitation without removing unrelated limitations.

Focused verification: 3 Settings article cases, 6 Settings auth cases, 5 dedicated My articles cases and 5 table tests passed. Headless Chrome on the existing build passed direct links, hydration identity, keyboard links, all six sorts with distinct and duplicate titles, filtered selection, zero matches, partial deletion and authorization. No console errors or horizontal overflow at 320, 390 or 1280 px. The package tests compare both renderer modes (SC-004).

## Dependencies & Execution Order

Setup → Foundation → story work → Polish. All three stories must pass before Phase 6. Foundation → US1 → US2 → US3 for the complete comparison. The function-only baseline can run after Phase 2. Serialize Settings edits. No dependency on 007; link preparation must not implement counting.

Within each story, finish the test group before the implementation tasks. Follow ID order for shared files. Rebuild changed workspace packages before testing consumers.

## Parallel Example: User Story 1

Run T004, T005, T006 in parallel on separate test files. Join their results before starting T007.

## Parallel Example: User Story 2

Run T009, T010 in parallel on separate test files. Join their results before starting T011.

## Parallel Example: User Story 3

Run T013, T014 in parallel on separate test files. Join their results before starting T015.

## Implementation Strategy

**MVP first**: Finish Phases 1–3. Demonstrate the hydrated two-row table and both links.

**Incremental delivery**: Verify US2 and US3 separately with fresh test data, rerun earlier checkpoints after each integration, then apply the release checks.
