# Tasks: Separate Worker entry

**Input**: `specs/023-separate-worker/` on `effect-4`. Read [spec](spec.md), [plan](plan.md), [research](research.md), [model](data-model.md), [operator contract](contracts/interface.md) and [verification](quickstart.md).

**Format**: `[P]` marks independent work within a test or implementation group. Paths start at the repository root. Field citations use exact names from the [state table](data-model.md#023-data-model). Write tests first. Confirm missing behavior fails and record existing passing guarantees before changing code.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Use Node 24 and the pnpm version in `package.json` to run `pnpm install --frozen-lockfile` and `pnpm turbo run build --filter=realworld`. Establish the existing web build baseline in `apps/realworld/test/build.test.ts`.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T002 [P] Factor one build per suite, isolated writable working directories, temporary file Db, captured output, bounded readiness waits and unconditional child cleanup into `apps/realworld/test/build.test.ts`. Keep the existing Standalone server assertions and allow reuse by 024.
- [X] T003 [P] Add independent scoped runtimes over one temporary SQLite file with controlled time and explicit restart barriers in `packages/jobs/src/__tests__/jobs.test.ts`. Prove scopes release connections without deleting the file.
- [X] T004 Run the refactored suites from `specs/023-separate-worker/quickstart.md` and verify no child process, timer or temporary data survives a failed assertion.

**Checkpoint**: Both fixtures work without a new Worker implementation. Phase 2 blocks all stories.

## Phase 3: User Story 1 - Resume welcome Mail after a restart (Priority: P1) MVP

**Goal**: Keep web registration available while the built Worker stops and restarts (FR-001, FR-002).

**Independent Test**: Start web only. Register Ada, start and stop the Worker after settlement, register Ben and restart only the Worker. Expect one correct welcome each, none while stopped and the original web PID (SC-001).

### Tests for User Story 1

- [X] T005 [P] [US1] Test both SSR entry names, production externalization, flag precedence, eager readiness, idle wait, SIGINT/SIGTERM disposal and sanitized startup failure in `packages/cli/src/__tests__/commands.test.ts`. Preserve dev `jobs:work`.
- [X] T006 [P] [US1] Test web-only dispatch without polling, unregistered Jobs, retry timing across runtime replacement, stale settlement and final failure isolation in `packages/jobs/src/__tests__/jobs.test.ts`.
- [X] T007 [P] [US1] Exercise the independent test in `apps/realworld/test/build.test.ts`. Check health, signed-in Home, anonymous HTML and Loader privacy, pending rows over two polls, occupied web port, idle shutdown, nonzero failed startup and no Worker HTTP listener.
- [X] T008 [P] [US1] Fail the first welcome send in `apps/realworld/test/mail.test.ts`, rebuild on the same Db and check no early send, one due success and no resend after another restart. Filter by subject and recipient.

### Implementation for User Story 1

- [X] T009 [US1] Extend the existing Vite SSR build in `packages/cli/src/commands.ts` with a virtual Worker input beside the web input, named entry files, shared chunks and unchanged production externals. Update build help and output without adding app file discovery.
- [X] T010 [US1] Implement the Worker entry lifecycle in `packages/cli/src/commands.ts` per `data-model.md` `Process.role` and `specs/023-separate-worker/contracts/interface.md`: set the flag before dynamic discovery, acquire ManagedRuntime eagerly, report readiness, retain an idle handle, dispose once on either signal or failure and never call serve.
- [X] T011 [US1] Connect the discovered `apps/realworld/modules/shared/services/jobs.layer.ts` to the built roles through existing Config in `packages/jobs/src/jobs.ts`. Preserve explicit overrides and the claim, retry and settlement rules for `data-model.md` `sleek_jobs.id`, `data-model.md` `sleek_jobs.tag`, `data-model.md` `sleek_jobs.payload`, `data-model.md` `sleek_jobs.unique_key`, `data-model.md` `sleek_jobs.attempts`, `data-model.md` `sleek_jobs.run_at` and `data-model.md` `sleek_jobs.reserved_until`. Reuse the queue without a Migration.
- [X] T012 [US1] Reuse the discovered `apps/realworld/modules/identity/services/welcome.layer.ts` unchanged: web dispatches `data-model.md` `SendWelcome.userId` from registration and the Worker resolves the recipient in `apps/realworld/modules/identity/services/welcome.tsx`. Keep the existing final-failure transaction in `packages/jobs/src/jobs.ts` for `data-model.md` `sleek_failed_jobs.id`, `data-model.md` `sleek_failed_jobs.tag`, `data-model.md` `sleek_failed_jobs.payload`, `data-model.md` `sleek_failed_jobs.error` and `data-model.md` `sleek_failed_jobs.failed_at`. Exercise the same Listener and handler in `apps/realworld/test/mail.test.ts` and inspect terminal rows without replay in `packages/jobs/src/__tests__/jobs.test.ts`.
- [X] T013 [US1] Rebuild CLI and workspace dependencies, then run T005–T008 using `specs/023-separate-worker/quickstart.md` and `pnpm turbo run test typecheck --filter=sleekstack`. Stop only between settled attempts.

**Checkpoint**: SC-001 passes with production output and no Vite process. No guarantee covers SMTP acceptance before settlement.

## Phase 4: User Story 2 - Run cleanup once per tick (Priority: P1)

**Goal**: Keep one nightly cleanup across overlapping Workers (FR-003).

**Independent Test**: Advance web alone across 03:00 UTC, then run two Workers across two more nights. Restart one within the first active minute. Expect no web claim, two active claims, two settled cleanups and River's used tag intact (SC-002).

### Tests for User Story 2

- [X] T014 [P] [US2] Test simultaneous claims, rollback on dispatch failure, duplicate suppression after settlement and no catch-up on restart in `packages/jobs/src/__tests__/jobs.test.ts`.
- [X] T015 [P] [US2] Add the independent clock scenario in `apps/realworld/test/articles.test.ts`. Seed River and an unused tag without delete or retag. Assert unused tag removal after the first tick and used tag retention after both.

### Implementation for User Story 2

- [X] T016 [US2] Reuse `apps/realworld/modules/articles/services/prune-tags-nightly.layer.ts` and `apps/realworld/modules/articles/services/prune-tags.layer.ts` unchanged in the discovered production Layer. Preserve the `packages/jobs/src/jobs.ts` transaction that claims `data-model.md` `sleek_schedule_ticks.name` and `data-model.md` `sleek_schedule_ticks.tick` together and enqueues only on a winning insert. Run the same Layers in separate Worker scopes in `apps/realworld/test/articles.test.ts`. Keep the web-only scope free of Schedule execution.
- [X] T017 [US2] Implement a test-only SQLite insert counter in `apps/realworld/test/articles.test.ts` keyed to `data-model.md` `sleek_jobs.tag` so deletion cannot hide duplicates. Compare insert deltas, retained claims and settlement at each clock barrier. Run both suites in `specs/023-separate-worker/quickstart.md`.

**Checkpoint**: SC-002 passes without changing the production cron, introducing a second scheduler or relying on wall time.

## Phase 5: User Story 3 - Keep the default deployment (Priority: P2)

**Goal**: Keep the default image self-contained (FR-004).

**Independent Test**: Run the unmodified image command without a Worker flag or SMTP. Fetch Home and register Ada. Expect one process, one welcome and a writable Mail preview (SC-003).

### Tests for User Story 3

- [X] T018 [P] [US3] Test unset and explicit true Config with automatic polling and Schedule execution in `packages/jobs/src/__tests__/jobs.test.ts` without manually invoking runPending.
- [X] T019 [P] [US3] Exercise default `node dist/server/index.js` startup in `apps/realworld/test/build.test.ts` after removing inherited flags. Verify Home, registration and one settled welcome without launching another process.

### Implementation for User Story 3

- [X] T020 [US3] Make the preview path used by `apps/realworld/modules/shared/services/mailer.layer.ts` resolve to writable `/data/mail` for the non-root user in `apps/realworld/Dockerfile`. Preserve the combined `data-model.md` `Process.role`, full dist copy, default CMD, volume and web health check.
- [X] T021 [US3] Run T018–T019 and the actual Docker smoke in `specs/023-separate-worker/quickstart.md`. Check health, one welcome by subject and recipient, preview creation and cleanup of the disposable container and volume.

**Checkpoint**: SC-003 passes without an external service or separate Worker command.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T022 [P] Update Worker terminology in `CONTEXT.md`, role settings in `apps/realworld/.env.example` and deployment tables in `README.md`, `apps/realworld/README.md`, `packages/cli/README.md` and `packages/jobs/README.md`.
- [X] T023 [P] Document both commands, shared persistent Db, startup order, Worker health check override, Mail limits and process-local Channels in `apps/docs/content/docs/deploy.mdx` and `apps/docs/content/docs/jobs.mdx`. Use realworld `<include>` samples only.
- [X] T024 Run `pnpm --filter docs generate:api` and every release command in `specs/023-separate-worker/quickstart.md`, including `apps/realworld/test/architecture.test.ts` and `apps/docs/test/guides.test.ts`. Report failures and skips. Never hand-edit generated files.
- [X] T025 Only after all three acceptance checks and release commands pass, close 8.6 and remove the separate Worker limitation from 2.15 in `ROADMAP.md`. Keep shared delivery open for 024.

## Dependencies & Execution Order

`Setup → Foundation → US1 → US2 → US3 → Polish` is the recommended delivery order. No prior feature is required. US2 can run after T004 using scoped Layers without US1. US3 tests the final build after T013 but needs no US2 data. Serialize changes to the Jobs and build suites. Run one dist writer at a time. Phase 6 requires all checkpoints. Feature 024 depends on verified 023 output.

## Parallel Example: User Story 1

After T004, write T005, T006, T007 and T008 in separate files. Finish the contract tests before T009.

## Parallel Example: User Story 2

Write T014 and T015 together after T006 releases the Jobs suite. Then integrate the clock and insert counter in order.

## Parallel Example: User Story 3

Write T018 and T019 together after earlier edits to those suites finish. Run the image check after T020.

## Implementation Strategy

**MVP first**: Complete T001–T013 and demonstrate the restart scenario. Then verify nightly overlap and the default image independently. Repeat all checkpoints before release. Preserve existing behavior where tests already pass.
