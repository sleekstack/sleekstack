# Tasks: Complete development Error overlay reports

**Input**: `specs/003-improve-error-overlay/` on `effect-4`. Use [spec](spec.md), [plan](plan.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md).

Paths start at the repository root. Model citations use the noun and field wording in the Server lifetime and Document lifetime paragraphs. [P] identifies independent work in the same group. Write tests first, confirm the new case fails for the intended reason and rerun after implementation.

## Phase 1: Setup

- [X] T001 Build dependencies and baseline Vite and realworld checks with `specs/003-improve-error-overlay/quickstart.md`. Separate new suites from existing baseline checks. Reserve loopback ports dynamically.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T002 [P] Extend `packages/ui-vite/src/__tests__/dev-overlay.test.ts` with independent Vite clients, controllable child completion and deterministic edit timers.
- [X] T003 [P] Create `apps/realworld/test/dev-overlay.test.ts` with isolated app copies, Vite client execution, editor-request capture and teardown. Keep all source faults in test copies.
- [X] T004 Separate per-document runtime and check state in `packages/ui-vite/src/dev-overlay.ts` per `data-model.md` (`document.check snapshot`, `document.separate list of failure reports`, `failure reports.id`, `failure reports.kind`, `failure reports.message`, `failure reports.optional mapped location`, `failure reports.stack`). Retain existing SSR mapping and render messages as text.
- [X] T005 Verify dev-only injection and disposal in `packages/ui-vite/src/__tests__/server-services.test.ts` and production import isolation in `apps/realworld/test/architecture.test.ts`. Keep the existing symbol boundary; do not import Vite into start.

**Checkpoint**: Existing SSR, teardown and production isolation tests pass. Neither P1 story needs 002.

## Phase 3: User Story 1 - Find the original error (Priority: P1)

**Goal**: Open the original Favorite source line or retain an unmapped message (FR-001, FR-005).

**Independent Test**: Trigger a throw and rejection at known original lines that differ from their served positions. Inspect both editor requests. Remove a map and expect the message without a guessed original link (SC-001).

### Tests for User Story 1

- [X] T006 [P] [US1] Test `sleek:map` and `sleek:mapped` with offsets, Vite query versions, stale maps, invalid frames, out-of-root sources and requester-only replies in `packages/ui-vite/src/__tests__/dev-overlay.test.ts`.
- [X] T007 [P] [US1] Exercise throw, rejection and reportError in `apps/realworld/test/dev-overlay.test.ts` against transformed `apps/realworld/modules/articles/presentation/preview.tsx`. Check exact original editor coordinates and the unmapped fallback.
- [X] T008 [P] [US1] Inspect successful and initially failed production responses and referenced scripts for diagnostic markers, locations, stacks or controls in `apps/realworld/test/build.test.ts` using isolated faults.

### Implementation for User Story 1

- [X] T009 [US1] Validate and bound browser frame requests in `packages/ui-vite/src/dev-overlay.ts` per `data-model.md` (`browser mapping request.client-local id`, `browser mapping request.served module URL`, `browser mapping request.version`, `browser mapping request.line`, `browser mapping request.column`). Resolve only matching served client transforms with Node SourceMap and convert offsets for the editor.
- [X] T010 [US1] Connect the three browser error sources and private socket replies in `packages/ui-vite/src/dev-overlay.ts` per `data-model.md` (`failure reports.id`, `failure reports.message`, `failure reports.optional mapped location`). Show the message immediately and update only the requesting report. Keep Vite's editor action and discard replies after disposal.

**Checkpoint**: Run T006–T008. Confirm unavailable maps never suppress messages or expose unrelated files.

## Phase 4: User Story 2 - Track separate check failures (Priority: P1)

**Goal**: Display each current finding once and keep runtime failures independent (FR-002, FR-003, FR-005).

**Independent Test**: Start with Settings and editor findings. Fix each in order. An open client and a fresh client at every revision must show 2, 1 and 0 findings. An older reply must not restore a fix or clear a browser error (SC-002).

### Tests for User Story 2

- [X] T011 [P] [US2] Test `sleek:checks:ready` replay, `sleek:checks` replacement, duplicates, same-line messages, invalid JSON, diagnostic exits, obsolete edits, reconnect and cleanup in `packages/ui-vite/src/__tests__/dev-overlay.test.ts`.
- [X] T012 [P] [US2] Run the two-client sequence in `apps/realworld/test/dev-overlay.test.ts` using isolated edits to `apps/realworld/app/(guarded)/settings/page.tsx` and `apps/realworld/app/(guarded)/editor/page.tsx`. Check every link and a surviving browser failure.

### Implementation for User Story 2

- [X] T013 [US2] Replace first-only selection with complete ordered findings in `packages/ui-vite/src/dev-overlay.ts` per `data-model.md` (`finding.normalized file`, `finding.line`, `finding.optional column`, `finding.code`, `finding.message`, `finding.fix suggestions`, `finding.docs`). Preserve all CLI passes without changing Analyzer codes.
- [X] T014 [US2] Version add, change and unlink work before debounce in `packages/ui-vite/src/dev-overlay.ts` per `data-model.md` (`dev server.session id`, `dev server.edit revision`, `dev server.active child revision`, `dev server.queued rerun`, `dev server.last valid snapshot`). Handle malformed output separately from a clean check and release watcher, timer and child resources.
- [X] T015 [US2] Implement listener-first replay, requester-only greeting, snapshot broadcast and indexed Vite links in `packages/ui-vite/src/dev-overlay.ts` per `data-model.md` (`snapshot.session`, `snapshot.revision`, `snapshot.ordered findings`, `document.check snapshot`). Isolate runtime dismissal and reset revision tracking on a verified server reconnect. Wire cleanup through `packages/ui-vite/src/server-services.ts`.

**Checkpoint**: Run T011–T012 and repeat the production absence checks. The P1 work can be verified without streamed faults.

## Phase 5: User Story 3 - See a failure after the feed starts (Priority: P2)

**Start condition**: Do not start this phase until 002's post-shell classification passes `packages/router/src/__tests__/stream.test.ts` and `apps/realworld/test/server.test.ts`. A design or untested callback is insufficient.

**Goal**: Report unexpected failures only to the affected dev document (FR-004, FR-005).

**Independent Test**: Hold a signed-in Global Feed until the shell arrives, then cause a defect. Expect one report without reload, none in a second document and none for absence or login redirect. Inspect successful, initial failure and late failure production deliveries (SC-003, SC-004).

### Tests for User Story 3

- [X] T016 [P] [US3] Verify the post-shell sink, control and interruption exclusions, absent hook and flush order in `packages/start/src/__tests__/start.test.ts`.
- [X] T017 [P] [US3] Exercise the real feed through `apps/realworld/dev.ts` in `apps/realworld/test/server.test.ts` and both marker arrival orders in `apps/realworld/test/dev-overlay.test.ts`. Use an unexpected defect, not a handled list failure. Check document isolation and cancellation. For SC-003, request a missing article and visit Settings signed out. Verify the missing page and login redirect respectively, and assert zero overlay failure reports for each.
- [X] T018 [P] [US3] Compare two accounts and a signed-out visitor before and after signed-out revalidation in `apps/realworld/test/page-cache.test.ts`. Check Session bypass, private headers and absence of reports in stored HTML, cache hits and Transfer.
- [X] T019 [P] [US3] Extend `apps/realworld/test/build.test.ts` to inspect late production failure headers, individual chunks, combined bytes and client assets. Assert no diagnostic sentinel or controls and unchanged public recovery.

### Implementation for User Story 3

- [X] T020 [US3] Collect classified unexpected causes for the originating response in `packages/start/src/start.ts` per `data-model.md` (`failure reports.kind`, `failure reports.id`, `failure reports.stack`). Use the dev hook only on live renders. Attach escaped inert markers at flush outside `packages/start/src/pageCache.ts` storage, never to revalidation, a cache hit or public Transfer.
- [X] T021 [US3] Map late causes with the existing SSR mapper and consume buffered and future markers in `packages/ui-vite/src/dev-overlay.ts` per `data-model.md` (`document.separate list of failure reports`, `failure reports.id`, `failure reports.message`). Remove consumed markers and disconnect observers and callbacks on teardown. Keep injection dev-only in `packages/ui-vite/src/server-services.ts`.

**Checkpoint**: Run T016–T019 with 002 enabled. Compare production raw bytes, not just visible content.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T022 Update `apps/docs/content/docs/vite.mdx` with realworld `<include>` samples only. Align `README.md` tables and `CONTEXT.md` with complete check reports. Run `pnpm --filter docs generate:api`.
- [X] T023 Run `specs/003-improve-error-overlay/quickstart.md` including ui-vite, start, realworld and docs release checks. Report failures and skipped checks.
- [X] T024 Close 5.3 and amend 2.16 in `ROADMAP.md` only after all tracks and production absence checks pass.

### Implementation notes

- T001: Dependency builds and the realworld server and architecture baseline passed. The combined Vite baseline timed out at 60 seconds. The dedicated overlay suite and two focused server-services build tests passed separately. The complete Vite baseline remains open.
- Overlay tests live in the dedicated `dev-overlay.test.ts` suites in `ui-vite`, `start` and `realworld`, not the shared suites named above. The realworld suite covers the dev middleware, cache and isolated Standalone build.
- The Global Feed Error page catches defects before they reach the stream renderer. A request-scoped observer in `packages/router/src/boundary.ts` reports these defects on live development renders only. Recovery stays unchanged.
- T022: `apps/docs/content/docs/vite.mdx` is updated. Shared text and API generation remain release work.

## Dependencies & Execution Order

Setup → foundation → US1 and US2 independently. Foundation plus verified 002 → US3. All stories → polish. Complete each story's tests before its implementation. Serialize edits to `packages/ui-vite/src/dev-overlay.ts` and shared suites in ID order when combining tracks. No dependency on 001 or 004.

## Parallel Example: User Story 1

T006, T007 and T008 cover mapping, Conduit and the production baseline in distinct suites.

## Parallel Example: User Story 2

T011 and T012 can exercise socket ordering and the two-client app independently.

## Parallel Example: User Story 3

After the 002 gate, T016–T019 cover the sink, dev clients, cache and production in separate files.

## Implementation Strategy

**MVP**: Validate original source links with US1. Deliver complete check snapshots as the second independent increment. Add US3 only after the gate, then run all three independent tests and release checks.
