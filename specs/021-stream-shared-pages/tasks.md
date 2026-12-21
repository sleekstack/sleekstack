# Tasks: Stream the first Shared page render

**Input**: `specs/021-stream-shared-pages/` on `effect-4`.

**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [quickstart](quickstart.md). Requires 002 and 020.

**Tests**: Package and realworld tests are mandatory. Run new tests first, confirm failures for missing behavior, and preserve passing regressions. Use controlled Loaders rather than timing thresholds.

## Format and path conventions

Paths are repository-relative. [USn] identifies the story. Run [P] tasks in parallel only within their group. Use exact field names from the linked data model.

## Implementation notes

Dedicated suites: `packages/ui/src/__tests__/stream-outcome.test.ts`, `packages/router/src/__tests__/stream-cache.test.ts`, `packages/start/src/__tests__/{capture,page-stream,page-disconnect}.test.ts` and `apps/realworld/test/{page-stream,page-stream-build}.test.ts`. The existing `page-cache.test.ts` covers both Session orders, languages, stale refresh and preparation. The built-server test holds the feed in an isolated app copy. No Page or browser API change was needed.

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 Verify 002's late Metadata and missing-page behavior in `packages/router/src/__tests__/stream.test.ts` and 020's conditional commit and stale-hit behavior in `packages/start/src/__tests__/start.test.ts`. Stop if either prerequisite is missing.
- [x] T002 Prepare isolated Home and travel fixtures with a controllable River Loader, a cold reset and an incremental reader in `apps/realworld/test/page-cache.test.ts`.

## Phase 2: Foundational (Blocking Prerequisites)

### Shared tests

- [x] T003 Add observer contract tests for nested swaps, final transfer ordering and exactly one terminal notification in `packages/ui/src/__tests__/stream.test.ts`.
- [x] T004 Test server-only outcome isolation across simultaneous requests and unchanged `handle` response shape in `packages/router/src/__tests__/stream.test.ts`.
- [x] T005 Use a controlled reader and recording store for cold GET contract tests for incremental reads, a second visitor mid-stream, split UTF-8 bytes, replay without a new render, stale refresh and forced preparation in `packages/start/src/__tests__/start.test.ts`.
- [x] T006 Test disconnect through `send` and `inDocument`, pending reads and upstream cancellation in `packages/start/src/__tests__/node.test.ts`.
- [x] T007 Cover pre-shell 404, late missing content with unchanged status, early and late redirect, interrupted boundary and recovered Loader failure in `packages/router/src/__tests__/stream.test.ts`.
- [x] T008 Assert no write on cancellation returning done, stream error, missing transfer, late cookie or private header, and no removal of a newer winner in `packages/start/src/__tests__/start.test.ts`.
- [x] T009 Instrument cold, warm and stale paths for zero Session store operations or capture allocation, final private headers and clean refresh services in `packages/start/src/__tests__/start.test.ts`.

### Shared implementation

- [x] T010 Extend the existing render options in `packages/ui/src/stream.ts` with a typed per-render observer for boundary exits and transfer completion per `data-model.md` (`Attempt.completionSignal`, `Outcome.state`). Reuse 002's head updates.
- [x] T011 Combine UI outcomes and server Loader exits before component recovery in `packages/router/src/loader.ts` and `packages/router/src/server.ts` per `data-model.md` (`Outcome.state`, `Attempt.completionSignal`). Preserve the public response and browser navigation behavior.
- [x] T012 Bind the observer and captured revision to the request in `packages/start/src/start.ts` per `data-model.md` (`Attempt.revision`, `Attempt.status`, `Attempt.publicHeaders`, `Attempt.initialHead`, `Attempt.completionSignal`). Reuse `specs/020-refresh-stale-pages/data-model.md` (`Variant.configuredOrigin`, `Variant.resolvedLocale`, `Variant.publicPathname`, `Variant.search`) without a stream-specific key.
- [x] T013 Place reader and buffer allocation behind the existing Session and public GET checks in `packages/start/src/start.ts` per `data-model.md` (`Attempt.sourceReader`, `Attempt.publicHeaders`). Preserve `Cache-Control: private, no-store` after header merging for live Sessions.
- [x] T014 Bind each anonymous drain to its own clean request services and release them at stream termination in `packages/start/src/start.ts` and `packages/start/src/services.ts` per `data-model.md` (`Attempt.completionSignal`, `Attempt.cancellationSignal`). Keep preferences and credentials out of encoded data.
- [x] T015 Preserve terminal exclusions across UI recovery, navigation, interruption and 002's missing-page handling in `packages/ui/src/stream.ts` and `packages/router/src/server.ts` per `data-model.md` (`Outcome.state`, `Attempt.status`, `Attempt.completionSignal`). Interrupt remaining fibers on cancellation.
- [x] T016 Observe cookie attempts through completion in `packages/start/src/services.ts` and check final rule headers in `packages/start/src/start.ts` per `data-model.md` (`Attempt.publicHeaders`, `Outcome.state`), even after the status is sent.
- [x] T017 Propagate socket close and consumer cancellation through the document wrapper and capture reader in `packages/start/src/node.ts` and `packages/start/src/pageCache.ts` per `data-model.md` (`Attempt.cancellationSignal`, `Attempt.sourceReader`, `Attempt.orderedByteChunks`). Release readers and staged memory on all exits.
- [x] T018 Prepare the revision and cancellation checks for competing cold attempts using 020's existing compare-and-store in `packages/start/src/pageCache.ts` per `data-model.md` (`Attempt.revision`, `Attempt.cancellationSignal`) and `specs/020-refresh-stale-pages/data-model.md` (`Revision.global`, `Revision.path`, `Revision.sequence`). Discard only the losing attempt.
- [x] T019 Implement pull-driven capture and an isolated eligibility check requiring clean EOF, successful observer completion and no exclusion before handing a candidate to the conditional writer in `packages/start/src/pageCache.ts` per `data-model.md` (`Attempt.sourceReader`, `Attempt.orderedByteChunks`, `Attempt.initialHead`, `Attempt.completionSignal`, `Outcome.state`). Forward bytes immediately and decode the accumulated bytes safely.
- [x] T020 Separate visitor consumption from actively drained anonymous refresh and preparation in `packages/start/src/start.ts` per `data-model.md` (`Attempt.sourceReader`, `Attempt.completionSignal`).

**Checkpoint**: Run T003–T009 with a controlled reader and recording store. Require request-local outcomes, one eligible completion for clean EOF and no stored result for cancellation, late exclusions, Sessions or losing revisions. Do not enable stream commits until these checks pass.

## Phase 3: User Story 1 - See Home before articles arrive (Priority: P1)

**Goal**: Deliver the existing Loading page immediately and reuse the completed response.

**Independent Test**: Hold River on cold Home and travel. Read the header and waiting state before release. Drain, then read warm. Require one list and one final set of Metadata with matching Loader data.

### Tests for User Story 1

- [x] T021 [P] [US1] Assert that swap application and hydration preserve one title, canonical, description and each Open Graph field in `packages/ui/src/__tests__/hydrate.test.ts`.
- [x] T022 [P] [US1] Exercise both cold paths and warm replay in `apps/realworld/test/page-cache.test.ts`; inspect visible River, decoded records, final Metadata and Loader call counts.
- [x] T023 [P] [US1] Exercise direct delivery through the built server in `apps/realworld/test/build.test.ts`, checking CSP, the document wrapper and completed head without a second feed request.

### Implementation for User Story 1

- [x] T024 [US1] Route `apps/realworld/app/(home)/loading.tsx` and `apps/realworld/app/_home.tsx` through normal Deferred loader delivery without a new Page option. Connect cold delivery and anonymous drains through T013–T020. Gate conditional storage on clean EOF and the observer, then close the consumer and replay through the existing wrapper in `packages/start/src/pageCache.ts` per `data-model.md` (`Attempt.status`, `Attempt.publicHeaders`, `Attempt.completionSignal`, `Attempt.revision`, `Outcome.state`). Preserve one complete wire representation and 020 completion-time deadlines.

**Checkpoint**: Run T021–T023 with the Phase 2 regressions. Both shells arrive early and replay has one list and one final head (FR-001–002, SC-001).

## Phase 4: User Story 2 - Keep incomplete feeds out of reuse (Priority: P1)

**Goal**: Reject every incomplete or invalidated attempt without disturbing a newer copy.

**Independent Test**: Reset travel for each failure or cancellation, then make a successful request. Separately publish Lake before the old list completes and check travel before and after the late finish.

### Tests for User Story 2

- [x] T025 [P] [US2] Test interrupted travel, failed Loader, empty success, recovery and publication of Lake while the old list waits in `apps/realworld/test/page-cache.test.ts`.

The shared safeguards are implemented in Phase 2. Verify them through the integrated path from Phase 3.

**Checkpoint**: Run T025 with the Phase 2 regressions. No excluded attempt is reused. Lake remains visible before and after the late finish (FR-003–004, SC-002–003).

## Phase 5: User Story 3 - Keep each reader’s feed private (Priority: P1)

**Goal**: Exclude Sessions from stream capture, replay and revalidation.

**Independent Test**: With only Ada favoriting River, compare Ada, Ben and a signed-out visitor on Home and travel before and after anonymous revalidation. Repeat in reverse order per language.

### Tests for User Story 3

- [x] T026 [P] [US3] Check 12 visits per order per language in `apps/realworld/test/page-cache.test.ts`, comparing header, encoded viewer, visible and encoded favorites, private Cache-Control and absence of Session markers in all public chunks and replay.

The shared safeguards are implemented in Phase 2. Verify them through the integrated path from Phase 3.

**Checkpoint**: Run T026 with the Phase 2 regressions. Both visit orders pass without Session capture or disclosure (FR-005–006, SC-004).

## Phase 6: Polish & Cross-Cutting Concerns

Scoped handoff: the cache guide is updated. No migration is required. Shared documentation, generated API, global verification and roadmap changes are outside this assignment. The guide suite reported a missing `routing.mdx` include at `app/article/[slug]/loading.tsx`.

- [x] T027 Update `CONTEXT.md`, relevant `README.md` tables, `apps/docs/content/docs/cache.mdx` and `apps/docs/content/docs/routing.mdx` with delivery and replay rules. Use realworld `<include>` samples only. Document any mandatory migration in `apps/docs/content/docs/upgrading.mdx`.
- [x] T028 Run `specs/021-stream-shared-pages/quickstart.md` including UI, router, start, realworld, API generation and docs checks. Report failures and skipped checks.
- [x] T029 After acceptance and all T028 checks pass, update 8.4 and remove only the first-render limitation from 2.7 in `ROADMAP.md`.

## Dependencies & Execution Order

Require 002 and 020 before setup. Complete setup and foundation before User Stories 1, 2 and 3, in that order. Run each test group before its implementation. Follow task order and stop at each failed safeguard or acceptance checkpoint. Serialize edits to shared files across test groups. Run phase 6 only after integrated acceptance. Do not release a single story separately.
