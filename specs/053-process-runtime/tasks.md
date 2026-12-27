# Tasks: Process runtime

From the [plan](plan.md). Write each test first and see it fail. **S** touches 1 or 2 files, **M** 3 to 5.

In `turbo`, `--filter=...<name>` selects a package and everything that uses it. `<name>...` selects what it depends on, which would skip the packages a change can break.

## Phase 1: Foundation

- [x] **T001 SQLite processes can start together** (S, no dependencies)
  - Accept: a write waits for another process's lock instead of failing. Three processes building one new file all succeed, five rounds (SC-009).
  - Files: `packages/db/src/sqlite.ts`, `packages/db/src/__tests__/sqlite.test.ts`, `packages/cache/src/__tests__/cache.test.ts`
  - Note: hold the lock from a child process. The wait blocks the thread, so a holder in the test's own process would never release it.
  - Verify: `pnpm turbo run test typecheck --filter=...@sleekstack/db`
- [x] **T002 An app runtime that can stop** (M, no dependencies)
  - Accept: `stop` runs the `onStop` Effects and waits for running calls, including calls they start, and only then closes the Layers. At the limit it interrupts the rest and reports how many. A finalizer that hangs holds it at most one second more.
  - Accept: the existing runtime and `start` tests pass unedited.
  - Files: `packages/runtime/src/runtime.ts`, `packages/runtime/src/index.ts`, `packages/runtime/src/__tests__/stop.test.ts`
  - Verify: `pnpm turbo run test typecheck --filter=...@sleekstack/runtime`
- [x] **T003 One owner for the process** (M, needs T002)
  - Accept: `SIGTERM` and `SIGINT` stop it with the plan's exit codes. A second signal ends it at once. A signal during the build closes what was built.
  - Accept: a failed start logs the setting's name for a `ConfigError` or `PublicValueError`, else the error's tag, and never a value. An invalid `SLEEK_STOP_TIMEOUT` is such a failure.
  - Files: `packages/runtime/src/process.ts`, `packages/runtime/src/index.ts`, `packages/runtime/src/__tests__/process.test.ts`
  - Verify: as T002

**Checkpoint A**: all packages pass `pnpm test` and `pnpm typecheck`. `pnpm bench` shows no slower request than before T002.

Reached 2026-12-24. Every package passes, Conduit with 612 tests and 37 skipped. Median milliseconds per request, best of three runs before and after: home page 0.298 and 0.301, article page 2.444 and 2.401, `ArticlesApi.list` 0.768 and 0.770, `GET /api/articles` 0.681 and 0.661. That Conduit run used `--maxWorkers=5`. With all workers on a busy machine some tests time out, a different number each run: 3 with the old SQLite driver, 9 and 1 with the new one.

## Phase 2: Web (user stories 1 and 2)

- [ ] **T004 `ready()` and counted After-work** (M, needs T002)
  - Accept: `ready()` builds the Layers with no request, and rejects when one fails. The first request still builds them in dev.
  - Accept: a stop right after a response waits for its After-work.
  - Files: `packages/start/src/start.ts`, `packages/start/src/services.ts`, `packages/start/src/__tests__/start.test.ts`
  - Verify: `pnpm turbo run test typecheck --filter=...@sleekstack/start`
- [ ] **T005 `run` drains the Node server** (M, needs T003 and T004)
  - Accept: a half-sent request gets its whole answer, and a new connection is refused. An event stream ends at once, one opened on a kept connection during the stop included. Kept-alive connections close after their last answer.
  - Accept: `serve` behaves as before.
  - Files: `packages/start/src/node.ts`, `packages/start/src/__tests__/node-run.test.ts`
  - Verify: as T004, then `pnpm check:packages`
- [ ] **T006 Conduit's built web server uses it** (M, needs T001 and T005)
  - Accept: SC-001, SC-002, SC-005, SC-006 and SC-007 pass against the built server.
  - Files: `packages/cli/src/commands.ts` (web entry), `packages/cli/src/__tests__/commands.test.ts`, `apps/realworld/test/build.test.ts`, `apps/realworld/Dockerfile` (its comment on the first request)
  - Verify: `pnpm turbo run test typecheck --filter=sleekstack --filter=realworld` and `pnpm --filter realworld check`

**Checkpoint B**: stop a running Conduit container during a registration and see the answer arrive. Review with the maintainer.

## Phase 3: Jobs, Worker and CLI (user stories 1 and 3)

- [ ] **T007 A Job survives a stop** (M, needs T002; can run beside T004 to T006)
  - Accept: when stopping starts, no Job is claimed, a claim already under way counts as running, and the current Job finishes with its services open.
  - Accept: a Job cut off at the limit is unreserved with its attempts as before, and a second Worker runs it at once (SC-004). A Worker whose reservation had expired cannot settle it. Runs on SQLite and Postgres.
  - Accept: Schedules still queue during the stop.
  - Files: `packages/jobs/src/jobs.ts`, `packages/jobs/src/__tests__/jobs.test.ts`, `packages/jobs/package.json`, `pnpm-lock.yaml`
  - Verify: `pnpm turbo run test typecheck --filter=...@sleekstack/jobs`
- [ ] **T008 The built Worker uses the shared process** (M, needs T003, T006 and T007)
  - Accept: the Worker entry has no signal handling or idle timer of its own. SC-003 passes in web and in the Worker. Without `CONDUIT_SECRET` it names the setting and exits 1.
  - Accept: three processes started together on a new Postgres database all start, or the failure is recorded and the deploy guide says to start one first.
  - Files: `packages/cli/src/commands.ts` (Worker entry), `packages/cli/src/__tests__/commands.test.ts` (its fake `effect` package goes), `apps/realworld/test/build.test.ts`
  - Verify: as T006
- [ ] **T009 One Ctrl-C stops an app command** (S, needs T008)
  - Accept: Ctrl-C interrupts the command's Effect, closes its Layers and exits 130, while `jobs:work` exits 0. `prerender` closes its Layers when it ends. `build` and `export` stop at the first Ctrl-C again.
  - Accept: `sleekstack run`, `commands` and `shell` reach their code. Today `bin/cli.js` prints the help for them. This separate bug is one line, and `run` cannot be tested from the shell without it.
  - Files: `packages/cli/src/commands.ts`, `packages/cli/src/__tests__/commands.test.ts`, `packages/cli/bin/cli.js`
  - Verify: `pnpm turbo run test typecheck --filter=sleekstack`, then Ctrl-C by hand during `sleekstack shell`

**Checkpoint C**: SC-001 to SC-009 pass. No entry has its own signal handling, except `runProcess`.

## Phase 4: Documentation

- [ ] **T010 Guides** (M, needs T009)
  - Accept: `deploy.mdx` covers startup failures, the restart policy, the stop order and `SLEEK_STOP_TIMEOUT`. `jobs.mdx` replaces "Stop between completed attempts". `cli.mdx` covers Ctrl-C, and `database.mdx` the lock wait. No code fences.
  - Files: those four guides
  - Verify: `pnpm turbo run test typecheck build --filter=docs`
- [ ] **T011 Records and release** (M, needs T010)
  - Accept: `CONTEXT.md` defines the new terms and updates Worker and Standalone server. The package README tables and API reference (`generate:api`) are current. A changeset exists. The Roadmap has the item, and `quickstart.md` holds the verification record.
  - Verify: every command in the [spec](spec.md#commands), with failures and skipped checks recorded

No section in `upgrading.mdx`: no app has to change its code.
