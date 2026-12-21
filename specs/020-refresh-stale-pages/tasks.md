# Tasks: Stale-while-revalidate for Shared pages

**Input**: `specs/020-refresh-stale-pages/` on `effect-4`.

**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [quickstart](quickstart.md). No roadmap prerequisite. Extend 2.7 and coordinate with 016–019 without requiring their delivery.

**Tests**: Package and realworld tests are mandatory. Run new tests before implementation, confirm the missing behavior, then rerun at each checkpoint. Preserve passing privacy regressions.

## Format and path conventions

Paths are repository-relative. [USn] identifies the story. Run [P] tasks in parallel only within their group. Use exact field names from the linked data model.

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 [P] Add controlled renders, an Effect test clock and per-variant store call counters to `packages/start/src/__tests__/start.test.ts`.
- [x] T002 [P] Prepare isolated River and travel data, a delayed feed and a publication helper in `apps/realworld/test/page-cache.test.ts`; avoid real-time sleeps for deadline tests.

## Phase 2: Foundational (Blocking Prerequisites)

### Shared tests

- [x] T003 Add shared memory and SQLite contract tests for simultaneous claims, renewal, owner loss, old tokens, competing connections, replacement and invalidating absent entries in `packages/cache/src/__tests__/cache.test.ts`.
- [x] T004 Test `contracts/interface.md` configuration errors, default zero, false freshness, legacy stores, 019 base-only preparation and blocking expiry, rejection of stale opt-in without all three ownership operations, malformed records, deadline arithmetic and isolated fresh, stale and expired reads in `packages/start/src/__tests__/start.test.ts`.
- [x] T005 Exercise absent copies, the 65/89/90 clock sequence, redirects, cookie writes, missing results, forced preparation, retry and zero writes for incomplete or superseded results using a recording store in `packages/start/src/__tests__/start.test.ts`.
- [x] T006 Contrast successful empty lists with recovered Loader failures and missing transfer in `packages/router/src/__tests__/stream.test.ts`.
- [x] T007 Assert zero Session reads, writes and claims, final private headers despite conflicting rules, and absence of visitor credentials during forced and stale refreshes in `packages/start/src/__tests__/start.test.ts`.

### Shared implementation

- [x] T008 Define or extend 019's optional pageVersions capability on CacheStore and PageStore in `packages/cache/src/cache.ts` and `packages/start/src/pageCache.ts`. Forward it through makeCache and type the shared read/commit Effect results and the optional claim/renew/release extension per `data-model.md` (`Revision.global`, `Revision.path`, `Revision.sequence`, `RefreshOwner.token`, `RefreshOwner.variant`, `RefreshOwner.revision`, `RefreshOwner.leaseExpiry`).
- [x] T009 [P] Implement atomic reads, claims, renewal, conditional writes and tag invalidation in `packages/cache/src/memory.ts` against `data-model.md` (`Revision.global`, `Revision.path`, `Revision.sequence`, `RefreshOwner.token`, `RefreshOwner.leaseExpiry`). Keep counters outside expiring entries.
- [x] T010 [P] Initialize generation and ownership tables and implement the same operations with short transactions in global, path, variant order in `packages/cache/src/database.ts` per `data-model.md` (`Revision.global`, `Revision.path`, `Revision.sequence`, `RefreshOwner.token`, `RefreshOwner.leaseExpiry`). Keep rendering outside locks and SQL portable across Dialects.
- [x] T011 Build public keys and locale-neutral tags from resolved routing values in `packages/start/src/pageCache.ts` per `data-model.md` (`Variant.configuredOrigin`, `Variant.resolvedLocale`, `Variant.publicPathname`, `Variant.search`, `Variant.tags`). Reuse 019's encoding if present.
- [x] T012 Validate optional `pageCache.stale` and store capability, retain blocking legacy operation without opt-in, and add the versioned Effect Schema codec in `packages/start/src/pageCache.ts` per `data-model.md` (`Copy.version`, `Copy.revision`, `Copy.status`, `Copy.headers`, `Copy.body`, `Copy.transfer`).
- [x] T013 Enforce Session bypass before store resolution and `Cache-Control: private, no-store` after all header merges in `packages/start/src/start.ts` and `packages/start/src/services.ts`. Exclude personalized redirects and cookie-setting rules per `data-model.md` (`Copy.headers`, `Copy.status`).
- [x] T014 Construct clean GETs for all generation paths in `packages/start/src/pageCache.ts` and `packages/start/src/start.ts` from `data-model.md` (`Variant.configuredOrigin`, `Variant.resolvedLocale`, `Variant.publicPathname`, `Variant.search`), not visitor headers or preference cookies.
- [x] T015 Reuse or add a server-only typed Loader exit signal before component recovery in `packages/router/src/loader.ts` and `packages/router/src/server.ts` to determine eligibility per `data-model.md` (`Copy.status`, `Copy.transfer`).
- [x] T016 Implement fresh, stale, miss and forced-read decisions, completion-time arithmetic and remaining store TTL in `packages/start/src/pageCache.ts` per `data-model.md` (`Copy.completedAt`, `Copy.freshUntil`, `Copy.hardUntil`).
- [x] T017 Join a current owner at hard expiry using local notification or bounded database rereads, then reread or render a current result in `packages/start/src/pageCache.ts` per `data-model.md` (`Copy.hardUntil`, `RefreshOwner.revision`, `RefreshOwner.leaseExpiry`). Skip obsolete owners after invalidation.
- [x] T018 Build the conditional write gate for ordinary, refresh and forced replacements on complete public success and captured generations in `packages/start/src/pageCache.ts` and `packages/start/src/start.ts` per `data-model.md` (`Copy.headers`, `Copy.body`, `Copy.transfer`, `Revision.global`, `Revision.path`, `Revision.sequence`). Discard failures without deleting newer copies and report only safe categories.

**Checkpoint**: Run T003–T007 against both stores and the isolated replacement gate. Require safe deadlines, complete public success, current revisions and live refresh ownership. Superseded owners cannot release successors. Excluded results and Sessions cause zero writes. Do not connect refresh until these checks pass.

## Phase 3: User Story 1 - Read while the feed refreshes (Priority: P1)

**Goal**: Serve a bounded older feed without blocking on refresh.

**Independent Test**: Prepare Home at 0, read at 59, hold refresh at 60 and complete ten visits before releasing it. Count one refresh. Check the changed count and new deadlines after completion.

### Tests for User Story 1

- [x] T019 [P] [US1] Check concurrent hits and independent tag progress in `packages/start/src/__tests__/start.test.ts`. Add the ten-visit test with a changed River favorite count to `apps/realworld/test/page-cache.test.ts`; compare markup and decoded Loader data after release.

### Implementation for User Story 1

- [x] T020 [US1] Connect all replacements to T018. Run claimed refreshes in the app lifetime with fresh anonymous request services in `packages/start/src/start.ts`. Renew, interrupt on ownership loss and release on every exit per `data-model.md` (`RefreshOwner.token`, `RefreshOwner.variant`, `RefreshOwner.revision`, `RefreshOwner.leaseExpiry`). Do not await rendering on stale hits.
- [x] T021 [US1] Enable 30 seconds in `apps/realworld/server.ts` and retain the existing 60-second values in `apps/realworld/app/(home)/page.tsx` and `apps/realworld/app/(home)/tag/[tag]/page.tsx` for the `data-model.md` (`Copy.freshUntil`, `Copy.hardUntil`) acceptance case.

**Checkpoint**: Run T019 with the Phase 2 regressions. Ten stale reads finish before one refresh. Check seconds 59 and 60, independent tag progress and the replacement count (FR-001–002, SC-001).

## Phase 4: User Story 2 - Stop using an obsolete feed (Priority: P1)

**Goal**: Stop reuse at expiry or publication, even if an old render finishes last.

**Independent Test**: Fail travel at 65, delay the retry at 89 and block the visit at 90. In a separate run publish Lake at 70 during refresh. Both subsequent visits must include Lake.

### Tests for User Story 2

- [x] T022 [P] [US2] Repeat the failure and retry clock sequence through the integrated refresh path in `packages/start/src/__tests__/start.test.ts`. Publish Lake via the real article service during a paused refresh in `apps/realworld/test/page-cache.test.ts`; check Home and travel across available origins, languages and queries before and after releasing the old result.

The shared safeguards are implemented in Phase 2. Verify them through the integrated path from Phase 3.

**Checkpoint**: Run T022 with the Phase 2 regressions. Check 65, 89 and 90 seconds. Failure never extends reuse and publication defeats obsolete results (FR-003–005, SC-002–003).

## Phase 5: User Story 3 - Keep each reader’s feed private (Priority: P1)

**Goal**: Isolate Sessions from all Shared page operations and keep public renders anonymous.

**Independent Test**: Only Ada favorites River. Compare Ada, Ben and a signed-out visitor on Home and travel before and after anonymous revalidation. Reverse order and repeat per language.

### Tests for User Story 3

- [x] T023 [P] [US3] Run 12 visits per order per language in `apps/realworld/test/page-cache.test.ts`; compare header, encoded viewer, visible and encoded favorite state, Cache-Control and absence of private markers in signed-out responses.

The shared safeguards are implemented in Phase 2. Verify them through the integrated path from Phase 3.

**Checkpoint**: Run T023 with the Phase 2 regressions. Both visit orders pass with no personal data in either public representation (FR-006–007, SC-004).

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T024 Update Shared page terminology in `CONTEXT.md`, relevant tables in `README.md` and the guide in `apps/docs/content/docs/cache.mdx` with an `<include>` of `apps/realworld/server.ts`. Document legacy store compatibility and add `apps/docs/content/docs/upgrading.mdx` guidance if migration becomes necessary.
- [x] T025 Run all commands and scenarios in `specs/020-refresh-stale-pages/quickstart.md`, including API generation, package and realworld checks and docs build. Report failures and skips.
- [x] T026 Only after all checks pass, update 8.3 and the stale-use limitation of 2.7 in `ROADMAP.md`.

## Dependencies & Execution Order

Keep one revision protocol with 019 for 021 and 022. Complete setup and foundation before User Stories 1, 2 and 3, in that order. Run each test group before its implementation. Follow task order and stop at each failed safeguard or acceptance checkpoint. Serialize edits to shared files across test groups. Run phase 6 only after integrated acceptance. Do not release a single story separately.
