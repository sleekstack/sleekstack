# Tasks: Host and header conditions for request rules

**Input**: `specs/005-condition-request-rules/` on `effect-4`, 2026-12-13.

**Prerequisites**: [Plan](plan.md), [specification](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md) and [verification guide](quickstart.md).

**Tests**: Constitution 1.0.0 requires package and realworld coverage. Write each story’s tests first. Confirm the new behavior fails before implementation; existing regression cases can already pass.

## Format and path conventions

Paths are repository-relative. [P] marks independent work within the same test group. [USn] identifies a story. Field citations use the exact entity labels in the local model, including spaces.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Run the frozen install in `specs/005-condition-request-rules/quickstart.md` on Node 22 with pnpm 11.1.3. Establish the current redirect and alias baseline in `packages/start/src/__tests__/start.test.ts`.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T002 Add reusable request cases for unconditional rules, mixed-case names, missing versus empty values, multiple conditions and path misses in `packages/start/src/__tests__/start.test.ts`.
- [X] T003 Extend PathRule and HeaderRule and their inherited redirect shape in `packages/start/src/rules.ts`. Keep exports in `packages/start/src/index.ts` compatible. See `data-model.md` `Rule.source`, `data-model.md` `Rule.host`, `data-model.md` `Rule.requestHeaders`, `data-model.md` `Rule.destination`, `data-model.md` `Rule.permanent`, `data-model.md` `Rule.headers`.
- [X] T004 Capture original request inputs before Middleware in `packages/start/src/start.ts` and add one pure eligibility predicate alongside paramsOf in `packages/start/src/rules.ts`. Do not copy the body or log values. See `data-model.md` `Request snapshot.hostname`, `data-model.md` `Request snapshot.pathname`, `data-model.md` `Request snapshot.search`, `data-model.md` `Request snapshot.Headers`, `data-model.md` `Rule.source`, `data-model.md` `Rule.host`, `data-model.md` `Rule.requestHeaders`.

**Checkpoint**: Complete the foundation before starting any story. Run the affected baseline tests and distinguish existing failures from new failures.

## Phase 3: User Story 1 - Follow old article links on the intended host (Priority: P1)

**Goal**: FR-001–003: Scope the permanent legacy link without changing other redirects.

**Independent Test**: Request the same three-entry query on LEGACY.example:8080, read.example and legacy.example.other. Only the first returns 308 with the complete ordered query.

### Tests for User Story 1

- [X] T005 [P] [US1] Test redirect fallthrough, host plus header conditions, unchanged unconditional rules, encoded params, raw query and 307/308 in `packages/start/src/__tests__/start.test.ts`.
- [X] T006 [P] [US1] Replace the unconditional legacy assertion in `apps/realworld/test/server.test.ts` with the three-host matrix and exact Location checks.

### Implementation for User Story 1

- [X] T007 [US1] Use the snapshot predicate in redirect selection in `packages/start/src/rules.ts` and `packages/start/src/start.ts`. Fill the chosen destination with captured params and append the original search. See `data-model.md` `Rule.source`, `data-model.md` `Rule.destination`, `data-model.md` `Rule.permanent`, `data-model.md` `Request snapshot.search`.
- [X] T008 [US1] Scope the permanent /articles/:slug redirect to legacy.example in `apps/realworld/server.ts`. See `data-model.md` `Rule.host`, `data-model.md` `Rule.destination`, `data-model.md` `Rule.permanent`.

**Checkpoint**: Run both redirect suites and verify SC-001 without configuring an alias.

## Phase 4: User Story 2 - Mark only matching responses (Priority: P1)

**Goal**: FR-001, FR-002, FR-005: Label only matching partner answers.

**Independent Test**: Send partner, public, Partner and no X-Edition to the same article. Only partner gets one label. Check a later mixed-case conflict and an unrelated header.

### Tests for User Story 2

- [X] T009 [P] [US2] Test combined conditions, redirect answers, skipped rules, name collisions, wrong paths, repeated Fetch values and original request values despite Middleware changes. Check replacement of matching names and preservation of security and Session controls in `packages/start/src/__tests__/start.test.ts`.
- [X] T010 [P] [US2] Publish sample and check the four edition cases and unchanged article body in `apps/realworld/test/server.test.ts`.
- [X] T011 [P] [US2] Test per-answer isolation on warm Shared pages for a guest and two accounts before and after signed-out revalidation in `apps/realworld/test/page-cache.test.ts`. Alternate matching and missing headers on a test-only Home rule. Check Session read/write bypass, private, no-store and public HTML and Loader payloads.

### Implementation for User Story 2

- [X] T012 [US2] Reduce eligible outputs by normalized name in headersFor in `packages/start/src/rules.ts`. Compute from the snapshot before Middleware and attach to individual answers after routing in `packages/start/src/start.ts`, outside cached responses. Preserve security and Session controls even on conflicting output names. See `data-model.md` `Rule.headers`, `data-model.md` `Rule.requestHeaders`, `data-model.md` `Rule.host`, `data-model.md` `Request snapshot.pathname`, `data-model.md` `Request snapshot.Headers`.
- [X] T013 [US2] Configure X-Conduit-Edition for partner requests to /article/:slug in `apps/realworld/server.ts`. See `data-model.md` `Rule.source`, `data-model.md` `Rule.requestHeaders`, `data-model.md` `Rule.headers`.

**Checkpoint**: Run the header and cache tests. Verify SC-002 and no label leakage.

## Phase 5: User Story 3 - Route an alias without changing its address (Priority: P2)

**Goal**: FR-004–005: Route the partner alias without changing its address or bypassing access checks.

**Independent Test**: Cross read.example and another host with partner and absent headers. Expect one article, three Home results and the same alias and query. A guarded rewrite must redirect a guest to login.

### Tests for User Story 3

- [X] T014 [P] [US3] Test 308 and 307 in both orders against an eligible rewrite, first eligible rewrite, no target rescan, original header path, method/body/header retention, off-origin rejection and routed Middleware input in `packages/start/src/__tests__/start.test.ts`.
- [X] T015 [P] [US3] Cover all four alias outcomes and rewrite markers in `apps/realworld/test/server.test.ts`.
- [X] T016 [P] [US3] Use a test-only Settings rewrite in `apps/realworld/test/auth.test.ts` to check signed-out denial, no private fields and authorized access.
- [X] T017 [P] [US3] Hydrate all four alias cases and verify unchanged visible address, ordered repeated query, one article and three Home results in `apps/realworld/test/article.test.ts`.

### Implementation for User Story 3

- [X] T018 [US3] Apply firstMatch to rewrite candidates after redirect selection in `packages/start/src/start.ts` and `packages/start/src/rules.ts`. Reject off-origin targets; pass the routed Request to Middleware and preserve the hydration marker. See `data-model.md` `Rule.destination`, `data-model.md` `Routed address.method`, `data-model.md` `Routed address.body`, `data-model.md` `Routed address.headers`, `data-model.md` `Routed address.search`.
- [X] T019 [US3] Add the partner /read/:slug rewrite and unconditional Home fallback in `apps/realworld/server.ts`. Keep language and guarded-path behavior in `apps/realworld/middleware.ts`. See `data-model.md` `Rule.host`, `data-model.md` `Rule.requestHeaders`, `data-model.md` `Rule.destination`.

**Checkpoint**: Run the alias matrix, competing rule and guard tests for SC-003 and SC-004.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T020 Update `apps/docs/content/docs/server.mdx` using only realworld `<include>` samples, starting with `apps/realworld/server.ts`. Explain the changed demo host and original versus routed inputs. Update API comments in `packages/start/src/rules.ts`.
- [X] T021 Update the relevant tables in `README.md`, `apps/realworld/README.md` and `packages/start/README.md`. Review API comments against the contract and run `pnpm --filter docs generate:api`. Never edit generated output by hand.
- [X] T022 Run every command and acceptance case in `specs/005-condition-request-rules/quickstart.md`, including the affected `AGENTS.md` checks. Run `apps/realworld/test/architecture.test.ts` with the app suite; add boundary coverage if imports cross a new boundary. Report failures and skips separately.
- [X] T023 Only after all checks and SC-001 through SC-004 pass, mark 5.5 complete in `ROADMAP.md` and correct its original 2.5 limitation without removing unrelated limitations.

## Dependencies & Execution Order

Setup → Foundation → story work → Polish. All three stories must pass before Phase 6. US1 and US2 need only the foundation. US3 integrates both. Serialize edits to the shared rule, server and test files. Coordinate 004 on the routed path; it is not a prerequisite.

Within each story, finish the test group before the implementation tasks. Follow ID order for shared files. Rebuild changed workspace packages before testing consumers.

## Parallel Example: User Story 1

Run T005, T006 in parallel on separate test files. Join their results before starting T007.

## Parallel Example: User Story 2

Run T009, T010, T011 in parallel on separate test files. Join their results before starting T012.

## Parallel Example: User Story 3

Run T014, T015, T016, T017 in parallel on separate test files. Join their results before starting T018.

## Implementation Strategy

**MVP first**: Finish Phases 1–3. Demonstrate the legacy link on all three hosts.

**Incremental delivery**: Verify US2 and US3 separately with fresh test data, rerun earlier checkpoints after each integration, then apply the release checks.
