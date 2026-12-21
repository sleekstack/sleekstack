# Tasks: Shared realtime broker for Notifications

**Input**: `specs/024-share-notifications/` on `effect-4`. Read [spec](spec.md), [plan](plan.md), [research](research.md), [model](data-model.md), [interface](contracts/interface.md) and [verification](quickstart.md).

**Format**: `[P]` marks independent work within a test or implementation group. Paths start at the repository root. Use exact field names from [data-model.md](data-model.md) and the [wire contract](contracts/interface.md#realtime). Write tests first and confirm failures for missing behavior. Retain passing baseline tests.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Confirm 023 passed `specs/023-separate-worker/quickstart.md` and provides both built roles and the shared build fixture in `apps/realworld/test/build.test.ts`. Block implementation if unavailable. Establish the Node 24 and pnpm baseline from `specs/024-share-notifications/quickstart.md`.
- [X] T002 Add the existing workspace version of `@effect/sql-pg` as a direct dependency in `packages/realtime/package.json` and regenerate `pnpm-lock.yaml` with pnpm. Use an existing isolated test broker via `CONDUIT_TEST_REALTIME_POSTGRES_URL` only for opt-in verification. Do not provision a service.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T003 [P] Add a reusable driver contract suite to `packages/realtime/src/__tests__/realtime.test.ts` for exact Channel matching, numeric JSON, multiple followers, cancellation and unchanged raw SSE. Run it against memory first.
- [X] T004 [P] Add a blank-line SSE parser and bounded stream cleanup to `apps/realworld/test/server.test.ts`. Exercise split and combined HTTP chunks, open comments and heartbeat comments without assuming one frame per read.
- [X] T005 [P] Add a server-import boundary check for `@sleekstack/realtime/postgres` in `apps/realworld/test/architecture.test.ts` with allowed Layer File and forbidden browser cases.
- [X] T006 Extend subscription typing in `packages/realtime/src/realtime.ts` and public types in `packages/realtime/src/index.ts` for the optional readiness Effect in `specs/024-share-notifications/contracts/interface.md`. Preserve one-argument drivers and raw streams. Run T003–T005 and typecheck.

**Checkpoint**: The memory baseline and import rules pass. No Postgres import enters the browser entry. Phase 2 blocks all stories.

## Phase 3: User Story 1 - See the current unread count (Priority: P1) MVP

**Goal**: Deliver a Worker change to the authorized viewer without a reload or account leak (FR-001, FR-002).

**Independent Test**: With separate built roles, open Ada at 1 and Ben at 3. Wait for the [SC-001 test barrier](contracts/interface.md#sc-001-test-barrier) before queuing the follow for Ada. Expect Ada at 2 before any fallback refresh, Ben still at 3 and a signed-out request denied. Switch Ada's browser to Ben and inject a late Ada event (SC-001).

### Tests for User Story 1

- [X] T007 [P] [US1] Create `packages/realtime/src/__tests__/postgres.test.ts` with two independent pools. Run the common driver contract and test confirmed LISTEN, one listener per process, no publisher-only listener, no double echo, invalid envelopes, UTF-8 size limits and resource release.
- [X] T008 [P] [US1] Add initial count, zero, no-store headers, forged Ada selectors as Ben, missing and expired Sessions and reconnect authorization cases in `apps/realworld/test/server.test.ts`. Check response bodies for private data.
- [X] T009 [P] [US1] Create `apps/realworld/test/live.test.ts` to exercise the bell with controlled EventSource callbacks. Verify Loader fallback, account switch, sign-out, same-username sign-in, late events, malformed counts and unmount cleanup.
- [X] T010 [P] [US1] Extend the single build in `apps/realworld/test/build.test.ts` with the independent scenario. Pass the same broker URL, temporary inbox Db and secret to both roles. Disable web Jobs. Add a bounded, test-only barrier observable by the parent: require confirmed LISTEN and completion of both streams' initial and confirmation refreshes, including trailing reads, with no pending or active read. Only then queue the Worker follow. Fail on any safety read or reconnect before Ada's publication-driven 2. Check the saved count and exclude driver code and secret values from client output.
- [X] T011 [P] [US1] Verify inbox persistence, full unread count beyond the inbox limit, correct recipient and numeric publication on notify and markAllRead in `packages/notifications/src/__tests__/notifications.test.tsx`.

### Implementation for User Story 1

- [X] T012 [US1] Implement the server-only `postgresRealtime` export in `packages/realtime/src/postgres.ts` and `packages/realtime/package.json` via scoped PgClient Layer acquisition. Encode and validate `data-model.md` `BrokerEnvelope.v`, `data-model.md` `BrokerEnvelope.channel` and `data-model.md` `BrokerEnvelope.json` per `specs/024-share-notifications/contracts/interface.md`. Check both JSON levels and the encoded byte limit. Use parameterized notify on the fixed SQL channel and sanitized diagnostics.
- [X] T013 [US1] Implement lazy process-wide LISTEN, confirmed readiness, exact local fan-out and last-follower cleanup in `packages/realtime/src/postgres.ts` per `data-model.md` `Listener.state`. Register local queues before listening and remove callbacks on cancellation. Do not put control events on the wire.
- [X] T014 [US1] Read optional redacted `CONDUIT_REALTIME_POSTGRES_URL` in `apps/realworld/modules/shared/services/config.ts`. Select the server subpath only on opt-in in `apps/realworld/modules/shared/services/realtime.layer.ts`. Keep memory otherwise. Propagate typed startup errors without exposing credentials.
- [X] T015 [US1] Implement the optional snapshot path in `packages/realtime/src/realtime.ts` using `data-model.md` `Bell.readInFlight` and `data-model.md` `Bell.refreshPending` for per-stream coordination. Subscribe before the first read, refresh from the supplied Effect on publication, preserve initial zero, heartbeat, headers and body-scope cancellation. Leave raw SSE unchanged.
- [X] T016 [US1] Integrate the existing `packages/notifications/src/notifications.ts` inbox with the snapshot in `apps/realworld/app/live/notifications/route.ts`. Run `asViewer` and `requireViewer` on every open, return empty 401 on failure and derive the Channel only from `data-model.md` `viewer.id`. Reuse the existing inbox insert and row mapping unchanged for `data-model.md` `sleek_notifications.id`, `data-model.md` `sleek_notifications.kind`, `data-model.md` `sleek_notifications.text`, `data-model.md` `sleek_notifications.url` and `data-model.md` `sleek_notifications.created_at`. Keep row details out of SSE. Capture Notifications and use unread over `data-model.md` `sleek_notifications.recipient` and `data-model.md` `sleek_notifications.read_at`. Ignore query selectors.
- [X] T017 [US1] Implement saved-inbox seeding and independent row checks for the built scenario in `apps/realworld/test/build.test.ts` using `data-model.md` `sleek_notifications.id`, `data-model.md` `sleek_notifications.recipient`, `data-model.md` `sleek_notifications.kind`, `data-model.md` `sleek_notifications.text`, `data-model.md` `sleek_notifications.url`, `data-model.md` `sleek_notifications.created_at` and `data-model.md` `sleek_notifications.read_at`. Trigger the live change through `apps/realworld/modules/identity/services/notify-followed.tsx`, not direct broker publication. Keep private fields out of SSE.
- [X] T018 [US1] Bind `follow` to the sign-in lifetime in `apps/realworld/modules/shared/live.ts` and `apps/realworld/app/layout.tsx` using `data-model.md` `Bell.generation`, `data-model.md` `Bell.source` and `data-model.md` `Bell.count`. Decode safe nonnegative integers, retire old sources and values before a viewer switch, ignore late callbacks and fall back only to the current viewer's Loader.
- [X] T019 [US1] Run T007–T011 including the shared delivery commands in `specs/024-share-notifications/quickstart.md`. Verify T010's test trace: the barrier acknowledges confirmed LISTEN and completed initial and confirmation refreshes for both streams before the Worker follow is queued. Require Ada's 2 from the Worker publication before any safety read or reconnect. Fail on missing evidence or a second web-side Worker. Treat absent broker coverage as unverified.

**Checkpoint**: SC-001 passes with direct HTTP access checks and browser lifecycle evidence. The broker remains optional.

## Phase 4: User Story 2 - Recover missed changes (Priority: P1)

**Goal**: Reconcile with saved state after either connection fails, even without a new publication (FR-003).

**Independent Test**: Start at 1, add two items while disconnected and mark the original read. Recover first the browser and in a fresh run only the broker. Expect the first synchronized count to be 2. Repeat ending at 0 and inject duplicate and older values (SC-002).

### Tests for User Story 2

- [X] T020 [P] [US2] Test first-read races, serialized and coalesced updates, distinct counts, failed reads, timer cancellation and publisher-only loss with controlled time in `packages/realtime/src/__tests__/realtime.test.ts`.
- [X] T021 [P] [US2] In `packages/realtime/src/__tests__/postgres.test.ts`, interrupt only the isolated test listener. Hold re-LISTEN behind a barrier and test confirmed recovery, repeated failures, bounded retry, cancellation during backoff and released pool capacity.
- [X] T022 [P] [US2] Add both outage sequences to `apps/realworld/test/build.test.ts` using the 023 children. Keep SSE open for broker loss, prevent periodic reads from masking recovery, inject stale publications and compare the first recovered frame to the saved count, including zero.
- [X] T023 [P] [US2] Verify broker publish failure cannot repeat a committed insert or Mail, erase saved Notifications or undo markAllRead in `packages/notifications/src/__tests__/notifications.test.tsx`.

### Implementation for User Story 2

- [X] T024 [US2] Implement the recovery fixture in `apps/realworld/test/build.test.ts` per [data-model.md recovery example](data-model.md#recovery-example). Scope the test-only update by `data-model.md` `sleek_notifications.id` and `data-model.md` `sleek_notifications.recipient`, setting `data-model.md` `sleek_notifications.read_at`. Use markAllRead for the zero run. Do not add a public method.
- [X] T025 [US2] Recover failed listener queues in `packages/realtime/src/postgres.ts` per `data-model.md` `Listener.state`. Release each failed scope, retry transient outages with the contract's capped backoff and refresh active subscriptions after confirmation. Bound publish to two seconds, log sanitized transport failures and preserve interruption without replaying the write.
- [X] T026 [US2] Complete the read loop for `data-model.md` `Bell.readInFlight` and `data-model.md` `Bell.refreshPending` in `packages/realtime/src/realtime.ts`: merge readiness, publication and configurable 30-second fallback triggers, serialize reads with a trailing refresh, suppress duplicates and end on read failure for authenticated reconnect. Never install a delayed payload as state.
- [X] T027 [US2] Run both outage variants and publisher-only failure from `specs/024-share-notifications/quickstart.md` with T020–T023. Verify no reload, no extra write, no stale regression and no leaked subscriptions.

**Checkpoint**: SC-002 passes independently of a later notification or browser reload.

## Phase 5: User Story 3 - Use local delivery by default (Priority: P2)

**Goal**: Preserve one-process operation without a broker (FR-004).

**Independent Test**: Unset the broker URL, start combined Conduit, notify Ben and reconnect him without publishing. Only Ben's count rises by one and the first reconnect frame matches the inbox (SC-003).

### Tests for User Story 3

- [X] T028 [P] [US3] Extend memory driver cases in `packages/realtime/src/__tests__/realtime.test.ts` with snapshot reconnect, zero, follower isolation and cancellation using the same assertions as the shared driver.
- [X] T029 [P] [US3] Add the independent default scenario to `apps/realworld/test/server.test.ts`. Assert no broker acquisition when the URL is absent, including when the inbox uses Postgres. Test invalid explicit settings separately without leaking the URL.

### Implementation for User Story 3

- [X] T030 [US3] Integrate the local subscription path in `packages/realtime/src/realtime.ts` using memory PubSub and the common snapshot path from T015 and T026. Preserve initial synchronization without requiring a broker readiness event or opening a network connection.
- [X] T031 [US3] Exercise the default Layer selection in `apps/realworld/modules/shared/services/realtime.layer.ts` via the local baseline in `specs/024-share-notifications/quickstart.md`. Run T028–T029 with broker settings removed and compare recipient and reconnect outcomes against T019 and T027.

**Checkpoint**: SC-003 passes locally without messaging infrastructure and on the opt-in driver in its separate test run.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T032 [P] Document optional configuration, trusted session-capable broker, process pairing, payload limit and outage behavior in `apps/realworld/.env.example`, `apps/docs/content/docs/realtime.mdx`, `apps/docs/content/docs/notifications.mdx` and `apps/docs/content/docs/deploy.mdx`. Use realworld `<include>` samples only. Keep the example disabled by default.
- [X] T033 [P] Update capability tables in `README.md`, `apps/realworld/README.md`, `packages/realtime/README.md` and `packages/notifications/README.md`. Distinguish memory scope, best-effort broker signals and saved inbox state.
- [X] T034 Include the server subpath in `apps/docs/scripts/generate-api.mjs`, run `pnpm --filter docs generate:api` and verify `apps/docs/test/guides.test.ts`. Do not hand-edit generated pages.
- [X] T035 Run all local, broker and release checks in `specs/024-share-notifications/quickstart.md`, including `apps/realworld/test/architecture.test.ts`. Report failures and skips separately. Do not count absent Postgres coverage as a pass.
- [X] T036 After all checkpoints and release checks pass, close 8.7 and update only the shared broker limitation of 1.15 in `ROADMAP.md`. Leave WebSockets out of scope.

## Verification record

- T020–T026 and T028–T030: Implemented the snapshot, listener and Worker recovery cases. The controlled transport verifies retry, timeout and cancellation. The local driver tests cover isolation, reconnect, stale signals and zero counts. The live checks below exercise both the Worker outage fixture and the listener.
- T033–T034: Updated package and app references. The API generator discovers `@sleekstack/realtime/postgres` through the package exports. Generation produced `api/realtime/postgres.md`. All four guide checks passed.
- T019: With explicit approval for this test only, used a fresh loopback-only PostgreSQL 17.12 container on a random port with Node 24.21.0. Verified the database identity before running. Both streams finished their initial and confirmation reads. Ada received `publication → read:2 → idle` while Ben stayed at 3. No safety read, reconnect or second Worker intervened.
- T027: Both browser and broker outage cases recovered the saved count of 2 or 0. Stale and duplicate signals did not change the result. The Postgres suite passed 9 tests and the guarded build and live run passed 28. All eight broker cases ran without skips. No sessions remained and the container was removed.
- T031: With broker settings removed, the local server and live suites passed 45 tests, memory Realtime passed 10 and Notifications passed 5. Both drivers preserved recipient isolation and returned the current count on reconnect.
- T032: Guides updated, and `apps/realworld/.env.example` holds the broker setting commented out, so the example stays disabled.
- T036 (2026-12-21, Node 22.20.0, disposable Postgres 17): `@sleekstack/realtime` passed 19 tests with `CONDUIT_TEST_REALTIME_POSTGRES_URL` set. The guarded `build.test.ts` run first failed both browser-outage cases: feature 051 had begun sending `text/event-stream` answers with gzip, and the compressed pipe kept a closed stream's subscription alive. Event streams are no longer compressed; then all four outage cases passed twice in focused runs, and the full file passed 26 of 27 once, its broker-outage case timing out under the file's load and passing alone. 8.7 closed.

- T035: 49 package and app tasks, Realworld Analyzer, API generation and 11 docs tasks passed. The default Realworld run passed 514 tests and skipped 11 (six optional database tests and five broker tests). The separate guarded run above covered the broker tests. No release check failed.

## Dependencies & Execution Order

`023 verified → Setup → Foundation → US1 → US2 → US3 → Polish`. US2 requires the US1 listener and snapshot. US3 needs US1's common snapshot but not US2's broker retry. Each checkpoint starts with fresh account state. Serialize edits to shared suites and `packages/realtime/src/realtime.ts`. Run only one build writer and one broker disruption scenario at a time. Phase 6 requires all three stories.

## Parallel Example: User Story 1

After T006, write T007–T011 in separate files. Run the broker suites sequentially against the isolated database.

## Parallel Example: User Story 2

After T019, write T020–T023 independently. T025 and T026 use separate files but must agree on the readiness contract before integration.

## Parallel Example: User Story 3

Write T028 and T029 together when the earlier suites are free. Use a clean environment for the default run.

## Implementation Strategy

**MVP first**: Complete T001–T019 and demonstrate authorized Worker delivery. Then verify recovery without another publication and prove local parity. Repeat all three checks before release. No broker deployment is part of these tasks.
