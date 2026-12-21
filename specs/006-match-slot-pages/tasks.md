# Tasks: URL-matched Slot Pages

**Input**: `specs/006-match-slot-pages/` on `effect-4`, 2026-12-13.

**Prerequisites**: [Plan](plan.md), [specification](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md) and [verification guide](quickstart.md).

**Tests**: Constitution 1.0.0 requires package and realworld coverage. Write each story’s tests first. Confirm the new behavior fails before implementation; existing regression cases can already pass.

## Format and path conventions

Paths are repository-relative. [P] marks independent work within the same test group. [USn] identifies a story. Field citations use the exact entity labels in the local model, including spaces.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Run the frozen install in `specs/006-match-slot-pages/quickstart.md` on Node 22 with pnpm 11.1.3. Block implementation until 001 passes its latest-navigation and Loading page checks in `packages/router/src/__tests__/navigation.test.ts`.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T002 Capture the existing default, intercept and main route inventory in `packages/ui-vite/src/__tests__/routes.test.ts` for eager and lazy builds.
- [X] T003 Define optional owner and candidate descriptors for Slot in `packages/router/src/slots.ts`, keeping manual calls compatible. Align the wrapper tuple type in `packages/ui-vite/src/routes.ts`. See `data-model.md` `Owner.layout file`, `data-model.md` `Owner.ancestry`, `data-model.md` `Owner.URL prefix`, `data-model.md` `Slot.owner`, `data-model.md` `Slot.name`, `data-model.md` `Slot.default Component`, `data-model.md` `Slot.candidates`.

**Checkpoint**: Complete the foundation before starting any story. Run the affected baseline tests and distinguish existing failures from new failures.

## Phase 3: User Story 1 - Open a tag with its sidebar (Priority: P1)

**Goal**: FR-001, FR-002, FR-004: Select a tag sidebar only under the active home layout.

**Independent Test**: Open travel and food directly and through Home. Inspect raw HTML and hydration for one matching sidebar per feed. Check the default, empty tag, locale and a Slot-only address returning 404.

### Tests for User Story 1

- [X] T004 [P] [US1] Replace the obsolete ordinary Page rejection in `packages/ui-vite/src/__tests__/routes.test.ts`. Cover static, dynamic and splat ordering, private files, equivalent patterns, missing owner, unsupported exports, file changes and eager/lazy parity.
- [X] T005 [P] [US1] Test stale inventory, missing imports, unsatisfied services and uncaught errors under owner layouts in `packages/analyze/src/__tests__/components.test.ts`.
- [X] T006 [P] [US1] Test nested and pathless owner confinement, rewritten paths, decoded scoped params, unchanged main Route, Loader keys and Metadata, fallback, empty Slot and a Slot-only URL with no main Page (404) in `packages/router/src/__tests__/router.test.ts`.
- [X] T007 [P] [US1] Exercise travel and food directly, hydrated and clicked from Home. Check one matching sidebar and feed in all four cases, empty feeds, searchable default and unknown main address (404 without sidebar) in `apps/realworld/test/feed.test.ts`.
- [X] T008 [P] [US1] Check Locale segment stripping and retained search in `apps/realworld/test/i18n.test.ts`.
- [X] T009 [P] [US1] Assert Standalone server parity for both tags, empty feed, default and missing main address in `apps/realworld/test/build.test.ts`.
- [X] T010 [P] [US1] Compare HTML and encoded Loaders for a guest and two accounts before and after Session-free revalidation in `apps/realworld/test/page-cache.test.ts`. Assert private, no-store and cache read/write bypass.

### Implementation for User Story 1

- [X] T011 [US1] Extend scanSlots, matchOrder, watched files, wrapper imports and type-only inventory in `packages/ui-vite/src/routes.ts`. Validate candidate exports and collisions with file context; exclude ordinary Slots from main and intercept tables. See `data-model.md` `Slot.owner`, `data-model.md` `Slot.name`, `data-model.md` `Slot.candidates`, `data-model.md` `Candidate.full path pattern`, `data-model.md` `Candidate.module identity`, `data-model.md` `Candidate.default Component`.
- [X] T012 [US1] Compare the inventory against disk and analyze candidate Components in the owning layout chain in `packages/analyze/src/components.ts`. Reuse stale declaration diagnostics. See `data-model.md` `Owner.ancestry`, `data-model.md` `Slot.owner`, `data-model.md` `Slot.name`, `data-model.md` `Candidate.module identity`.
- [X] T013 [US1] Resolve ordinary candidates inside Slot after main matching, using the routed path without the Locale segment. Select the first matching pattern, otherwise the default or nothing, in `packages/router/src/slots.ts`. Provide the candidate Route locally; retain main Loader keys, Metadata and fallback behavior. See `data-model.md` `Active match.pathname`, `data-model.md` `Active match.params`, `data-model.md` `Active match.search`, `data-model.md` `Active match.active layout chain`, `data-model.md` `Candidate.full path pattern`, `data-model.md` `Candidate.default Component`, `data-model.md` `Slot.candidates`, `data-model.md` `Slot.default Component`.
- [X] T014 [US1] Extract the home shell and reusable searchable Sidebar in `apps/realworld/app/_home.tsx`. Add `apps/realworld/app/(home)/layout.tsx` with children and sidebar props; keep Your Feed separate. See `data-model.md` `Slot.name`, `data-model.md` `Slot.owner`.
- [X] T015 [US1] Move popularTags to `apps/realworld/app/(home)/layout.tsx` from `apps/realworld/app/(home)/page.tsx` and `apps/realworld/app/(home)/tag/[tag]/page.tsx`. Preserve feed Loading pages, revalidate and staticParams.
- [X] T016 [US1] Add `apps/realworld/app/(home)/@sidebar/default.tsx` and `apps/realworld/app/(home)/@sidebar/tag/[tag]/page.tsx` using the scoped tag. Run Vite via `pnpm turbo run build --filter=realworld` to generate declarations. See `data-model.md` `Slot.default Component`, `data-model.md` `Active match.params`.

**Checkpoint**: Verify SC-001 and the empty and missing cases of SC-004 in development and built output.

## Phase 4: User Story 2 - Restore the sidebar with history (Priority: P1)

**Goal**: FR-003: Restore both regions together without a second history stack.

**Independent Test**: Visit Home, travel and food. Go Back twice and Forward once. Expect travel, default and travel. Release an abandoned visit after Back and check both regions remain unchanged.

### Tests for User Story 2

- [X] T017 [P] [US2] Test stale completions during Back and while a newer Loading page is active in `packages/router/src/__tests__/navigation.test.ts`.
- [X] T018 [P] [US2] Assert travel/default/travel for linked feed and sidebar after Back/Back/Forward. Check query changes preserve selection and releasing a late tag after Back leaves Home unchanged in `apps/realworld/test/feed.test.ts`.

### Implementation for User Story 2

- [X] T019 [US2] Apply 001’s current-navigation guard to Page and Slot publication and pending cleanup in `packages/router/src/history.ts`. Derive selection on pop and hydration from the routed match, including rewritten paths. See `data-model.md` `Active match.pathname`, `data-model.md` `Active match.search`, `data-model.md` `Active match.params`.
- [X] T020 [US2] Keep the tag label derived from the current Route instead of retained local state in `apps/realworld/app/(home)/@sidebar/tag/[tag]/page.tsx`. Verify query-only updates do not select a different pattern. See `data-model.md` `Active match.params`, `data-model.md` `Active match.search`.

**Checkpoint**: Verify SC-002 and the query case of SC-004 with controlled completion order.

## Phase 5: User Story 3 - Open an article over Your Feed (Priority: P2)

**Goal**: FR-005: Preserve browser-only article interception over Your Feed.

**Independent Test**: Sign in as a follower. Open, close with Back, reopen and reload. Expect modal counts 1, 0, 1, 0. Direct load shows the full article.

### Tests for User Story 3

- [X] T021 [P] [US3] Cover same-named Slots under different owners, legacy manual intercepts and retained ordinary matches in `packages/router/src/__tests__/intercept.test.ts`.
- [X] T022 [P] [US3] Extend the follower case in `apps/realworld/test/feed.test.ts` to verify retained feed, modal counts 1/0/1/0 on open/Back/reopen/reload, full article on reload and fresh direct visit and absence of the home sidebar.

### Implementation for User Story 3

- [X] T023 [US3] Carry owner identity on generated intercepts in `packages/ui-vite/src/routes.ts` and qualify overrides in `packages/router/src/history.ts`. Preserve manual under matching and the retained Page match. See `data-model.md` `Slot.owner`, `data-model.md` `Slot.name`, `data-model.md` `Active match.pathname`.
- [X] T024 [US3] Apply eligible override precedence only within its owner in `packages/router/src/slots.ts`. Verify existing wiring in `apps/realworld/app.tsx` requires no separate Slot history. See `data-model.md` `Slot.owner`, `data-model.md` `Slot.name`, `data-model.md` `Slot.candidates`.

**Checkpoint**: Verify SC-003 with one retained feed and no modal on reload.

## Scoped verification

- T001: prerequisites reported complete; navigation baseline rerun on Node 22.20.0 and pnpm 11.1.3.
- T005, T006 and T021: dedicated `packages/analyze/src/__tests__/slots.test.ts` and `packages/router/src/__tests__/slots.test.ts`. Existing manual intercept tests still pass. T008 runs in `apps/realworld/test/feed.test.ts` with the localized browser base.
- T019: the existing visit guard covers both regions because Slot selection occurs inside Page rendering. Back and a newer pending visit both discard a late result. No second history or pending state was added.
- Scoped build, typechecks, Realworld Analyzer check, Standalone case and 006 assertions passed. The combined feed, page-cache and architecture run had 61 passes and two failures: `/tag/hover` and `/tag/raced` made an extra `IdentityApi.avatarResizeEnabled` call after prefetch. Recheck with the avatar work before release.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T025 Update `apps/docs/content/docs/routing.mdx` using only realworld `<include>` samples, starting with `apps/realworld/app/(home)/layout.tsx`. Update Slot vocabulary in `CONTEXT.md`, discovery in `packages/ui-vite/README.md` and comments in `packages/router/src/slots.ts`. For any new AnalyzeCode, update `packages/analyze/src/errorCodes.ts` and `apps/docs/content/docs/errors.mdx`.
- [X] T026 Update the relevant tables in `README.md`, `apps/realworld/README.md` and `packages/router/README.md`. Review API comments against the contract and run `pnpm --filter docs generate:api`. Never edit generated output by hand.
- [X] T027 Run every command and acceptance case in `specs/006-match-slot-pages/quickstart.md`, including the affected `AGENTS.md` checks. Run `apps/realworld/test/architecture.test.ts` with the app suite; add boundary coverage if imports cross a new boundary. Report failures and skips separately.
- [X] T028 Only after all checks and SC-001 through SC-004 pass, mark 5.6 complete in `ROADMAP.md` and correct its original 2.6 limitation without removing unrelated limitations.

## Dependencies & Execution Order

Setup → Foundation → story work → Polish. All three stories must pass before Phase 6. 001 → foundation → US1 → US2 and US3. Serialize history.ts and feed.test.ts changes, including any concurrent 007 work. No dependency on counting.

Within each story, finish the test group before the implementation tasks. Follow ID order for shared files. Rebuild changed workspace packages before testing consumers.

## Parallel Example: User Story 1

Run T004, T005, T006, T007, T008, T009, T010 in parallel on separate test files. Join their results before starting T011.

## Parallel Example: User Story 2

Run T017, T018 in parallel on separate test files. Join their results before starting T019.

## Parallel Example: User Story 3

Run T021, T022 in parallel on separate test files. Join their results before starting T023.

## Implementation Strategy

**MVP first**: Finish Phases 1–3. Demonstrate one sidebar for each direct and clicked tag, plus the default.

**Incremental delivery**: Verify US2 and US3 separately with fresh test data, rerun earlier checkpoints after each integration, then apply the release checks.

The later root Loader prefetch fix includes avatar mode. All 43 feed tests passed with the original request assertions.
