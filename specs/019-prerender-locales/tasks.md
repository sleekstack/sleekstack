# Tasks: Localized prerendering

**Input**: `specs/019-prerender-locales` on `effect-4`. See [plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md).

Repository-relative paths. Write the package and realworld tests first. Confirm the new cases fail for the intended reason, then implement and rerun. [P] marks independent work within a group. Model citations use the exact entity and field wording from the linked prose definitions.

## Phase 1: Setup (Shared Infrastructure)

**Dependencies**: 8.2 requires 016 (7.4). Reuse 2.7 and 2.12. Neither 017 nor 018 is required: segment mode uses the configured build origin. Supply committed path outcomes to 022. Align generation handling with 020 and 021 without requiring stale reuse or streaming delivery.

- [X] T001 Confirm 016 entry selection in `apps/realworld/middleware.ts` and prepare isolated River, travel and reader data with render counters in `apps/realworld/test/page-cache.test.ts`

## Phase 2: Foundational (Blocking Prerequisites)

Complete these tasks before starting any story.

- [X] T002 Test pageVersions read, empty invalidation and competing commits from one revision in memory and SQLite in `packages/cache/src/__tests__/cache.test.ts`. Assert exactly one `true` and one `false`; defects must propagate. In `packages/start/src/__tests__/start.test.ts` require zero store resolution, reads or commits for Sessions and known private, failed or cookie-setting results. Assert final Session headers are private, no-store. Verify fresh anonymous services without Cookie or Authorization for discovery, live and prepared rendering and revalidation. Require zero commits for late private/no-store headers, Set-Cookie, non-200, failure, incomplete or unknown completion. Use a confirmed public 200 as a positive control. Pause live and prepared render callbacks after read. Assert no open read transaction and require a second SQLite client to finish invalidation before releasing each barrier. Fail on busy or timeout, release in cleanup and assert strict `false` with no obsolete write.
- [X] T003 First install and test the shared guard in `packages/start/src/start.ts` and `packages/start/src/pageCache.ts`. Bypass Sessions and known private, failed or cookie-setting results before any store resolution or versioned read. Force private, no-store after Session header merging. Use fresh anonymous services without Cookie or Authorization for discovery, rendering and revalidation. Block commits unless final headers and completion prove a complete public 200 without private/no-store directives or Set-Cookie. Fail closed pending T013. (`data-model.md` `Preparation target.configured public origin`) (`data-model.md` `Localized copy.safe response headers`) (`data-model.md` `Localized copy.complete body`) (`data-model.md` `Localized copy.matching Loader payload`) Reuse or define 020’s optional pageVersions on CacheStore and PageStore in `packages/cache/src/cache.ts` and `packages/start/src/pageCache.ts`. Forward it through makeCache. Use the contract’s read and boolean commit Effects; preserve 020’s optional claim/renew/release extension. Reject localized preparation without read and commit; retain legacy blocking mode otherwise. Before live misses and prepared renders, read the variant and neutral tags, end the transaction and pass the captured revision to completion. (`data-model.md` `Revision.global`) (`data-model.md` `Revision.path`) (`data-model.md` `Revision.sequence`) (`data-model.md` `Localized copy.variant identity`) (`data-model.md` `Localized copy.neutral path tag`) (`data-model.md` `Generation.monotonic counter per tag`)
- [X] T004 Implement consistent reads and atomic commits in `packages/cache/src/memory.ts` and `packages/cache/src/database.ts`. Compare all three revision components, return `false` on mismatch or advance sequence and return `true` on atomic replacement. Advance counters and delete tagged copies atomically even for empty invalidations. Use short transactions in stable global, path, variant lock order. Keep counters outside expiring entries. (`data-model.md` `Revision.global`) (`data-model.md` `Revision.path`) (`data-model.md` `Revision.sequence`) (`data-model.md` `Localized copy.variant write sequence`) (`data-model.md` `Generation.monotonic counter per tag`) (`data-model.md` `Localized copy.global and path generations`)
- [X] T005 Verify CLI and package boundaries in `apps/realworld/test/architecture.test.ts` and keep app-specific selection out of framework imports.

**Checkpoint**: Require T002 privacy checks to pass before enabling versioned access. Run T002 against both stores before US1 using controlled completion signals. Verify the second SQLite client completes while each render is paused.

## Phase 3: User Story 1 - Read a prepared feed in the chosen language (Priority: P1) MVP

**Goal**: Serve prepared English and German feeds with live Metadata (FR-001–002, FR-004).

**Independent Test**: Prepare Home and travel in both languages. Verify all four first hits avoid rendering and match live documents in both orders. Fail one German path and keep the English sibling and a localized empty feed.

### Tests for User Story 1

- [X] T006 [P] [US1] Test target expansion, missing capabilities, origin conflicts and partial outcomes. Assert prerenderReport maps `true` to stored and `false` to failed with reason invalidated, with separate store defects. Repeat T002 exclusions with actual router completion in `packages/start/src/__tests__/start.test.ts`
- [X] T007 [P] [US1] Test final Deferred loader failures, redirects, not-found and cancellation in `packages/router/src/__tests__/stream.test.ts`
- [X] T008 [P] [US1] Test success lists, partial failure exit and legacy CLI support in `packages/cli/src/__tests__/commands.test.ts`
- [X] T009 [P] [US1] Verify prepared reuse, language and wrapped Metadata in `apps/realworld/test/page-cache.test.ts` and `apps/realworld/test/site-files.test.ts` and `apps/realworld/test/build.test.ts`

### Implementation for User Story 1

- [X] T010 [US1] Declare Home staticParams in `apps/realworld/app/(home)/page.tsx` and reuse selected tags in `apps/realworld/app/(home)/tag/[tag]/page.tsx` with explicit locale targets in `apps/realworld/server.ts` (`data-model.md` `Preparation target.configured public origin`) (`data-model.md` `Preparation target.language`) (`data-model.md` `Preparation target.Base`) (`data-model.md` `Preparation target.selected neutral path`)
- [X] T011 [US1] Expand unique anonymous staticPaths once in `packages/start/src/start.ts` and resolve expiry against the neutral route. Preserve unconfigured behavior. (`data-model.md` `Preparation target.empty parameter set`) (`data-model.md` `Preparation target.encoded path`) (`data-model.md` `Localized copy.expiry from the neutral route`)
- [X] T012 [US1] Share localized Metadata and language between live and prepared Pages in `apps/realworld/app/_home.tsx` and `apps/realworld/app/_messages.ts` and both Page exports in `apps/realworld/app/(home)/page.tsx` and `apps/realworld/app/(home)/tag/[tag]/page.tsx` (`data-model.md` `Localized copy.language`) (`data-model.md` `Localized copy.encoded head`)
- [X] T013 [US1] Expose final render success from `packages/router/src/server.ts` and apply T003’s guard in `packages/start/src/pageCache.ts` before pageVersions.commit. Reject private/no-store, Set-Cookie, failed, non-200 or incomplete responses after final header merging and Deferred completion. Commit eligible copies with the original revision without delaying 021 delivery. Pass the boolean through unchanged; never retry the body after `false`. (`data-model.md` `Localized copy.variant write sequence`) (`data-model.md` `Localized copy.status`) (`data-model.md` `Localized copy.safe response headers`) (`data-model.md` `Localized copy.complete body`) (`data-model.md` `Localized copy.matching Loader payload`) (`data-model.md` `Localized copy.global and path generations`)
- [X] T014 [US1] Add prerenderReport and derive the successful path list in `packages/start/src/start.ts` preserving sibling successes and separating discovery failures. Only prerenderReport maps `true` to stored and `false` to failed with reason invalidated. Distinguish skipped commits and store defects. (`data-model.md` `Outcome.public localized path`) (`data-model.md` `Outcome.status`) (`data-model.md` `Outcome.bounded reason`)
- [X] T015 [US1] Report successes and failed paths separately with a nonzero failure exit and legacy list fallback in `packages/cli/src/commands.ts` (`data-model.md` `Outcome.public localized path`) (`data-model.md` `Outcome.bounded reason`)

**Checkpoint**: Run the US1 tests and repeat the independent test without relying on data from another story.

## Phase 4: User Story 2 - See a new article in both languages (Priority: P1)

**Goal**: Make publication win over older renders in both languages (FR-003).

**Independent Test**: Pause the German travel render. Publish Lake, read four fresh results, then release the older render. Confirm Lake remains and unrelated tags are unaffected.

### Tests for User Story 2

- [X] T016 [P] [US2] Race global and path invalidation against delayed writes using memory and two SQLite clients. Assert `true` for the fresh replacement and `false` for the obsolete commit in `packages/cache/src/__tests__/cache.test.ts`
- [X] T017 [P] [US2] Test delayed preparation and live misses with two queries and an unrelated tag in `apps/realworld/test/page-cache.test.ts`

### Implementation for User Story 2

- [X] T018 [US2] Expose the committed revision for 020–022 in `packages/start/src/pageCache.ts` using the foundation’s shared live and prepared variant identity and neutral tag. Expose evidence only for `true` commits. (`data-model.md` `Localized copy.variant write sequence`) (`data-model.md` `Localized copy.variant identity`) (`data-model.md` `Localized copy.neutral path tag`) (`data-model.md` `Localized copy.global and path generations`)
- [X] T019 [US2] Verify or correct post-commit Home and encoded tag invalidation in `apps/realworld/modules/articles/services/articles.ts` and advance tags atomically on invalidation in `packages/cache/src/cache.ts` (`data-model.md` `Generation.monotonic counter per tag`)
- [X] T020 [US2] Verify in `apps/realworld/test/page-cache.test.ts` that the delayed German render reports failed with reason invalidated, is absent from the success list and cannot replace Lake on any of the four paths. Check the four first visits after publication and repeat after release.

**Checkpoint**: Run the US2 tests and repeat the independent test without relying on data from another story.

## Phase 5: User Story 3 - Keep each reader’s feed private (Priority: P1)

**Goal**: Keep reader state out of preparation and public reuse (FR-005–006).

**Independent Test**: Check 12 visits per language in each order across Home and travel. Only Ada favorites River. Inspect headers, viewer and flags before and after anonymous revalidation.

### Tests for User Story 3

- [X] T021 [P] [US3] Test anonymous service credentials, private, no-store and zero Session reads or writes in `packages/start/src/__tests__/start.test.ts`
- [X] T022 [P] [US3] Check both visitor orders, neutral Loader keys and localized HTML links in `apps/realworld/test/page-cache.test.ts` and opposing preferences in `apps/realworld/test/i18n.test.ts`

### Integration verification for User Story 3

- [X] T023 [US3] Verify T003 through `apps/realworld/test/page-cache.test.ts`: inspect anonymous discovery, rendering and revalidation across both languages and confirm both Sessions bypass all shared operations before store resolution.
- [X] T024 [US3] Verify T003 and T013 together in `packages/start/src/__tests__/start.test.ts`: inject private, failed, truncated and cookie-setting responses through live and prepared paths. Assert no commit and no replacement of the prior eligible copy.

**Checkpoint**: Run the US3 tests and repeat the independent test without relying on data from another story.

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T025 Update `apps/docs/content/docs/cache.mdx` and `apps/docs/content/docs/i18n.mdx` and `apps/docs/content/docs/cli.mdx` with realworld <include> samples only. Document required migrations in `apps/docs/content/docs/upgrading.mdx`
- [X] T026 Update the Shared page definition in `CONTEXT.md` and the tables in `README.md` `apps/realworld/README.md` `packages/cache/README.md` `packages/start/README.md` `packages/router/README.md` `packages/cli/README.md`
- [X] T027 Regenerate API pages with pnpm --filter docs generate:api from `apps/docs/package.json` and let Vite generate declarations. Verify guide includes in `apps/docs/test/guides.test.ts`
- [X] T028 Run all focused, package, realworld, Analyzer and docs checks in `specs/019-prerender-locales/quickstart.md` and record any failures or skips. Only after all checks pass, update the item and original limitation in `ROADMAP.md`

### Scoped verification

- T001–T024: Reused the integrated `pageVersions` stores and router completion signals. The Home layout exports the shared feed Metadata because Page exports inside the loading boundary arrive after the initial document head. Both language variants keep the neutral route's 60-second lifetime.
- Focused Vitest runs passed: Cache (20), router stream (5), Start including capture and page streams (119), CLI commands (16), Realworld page cache, i18n, site files and architecture (61), and the Standalone server test (1). The SQLite tests used local files or in-memory databases only. Start build and Cache, router, Start, CLI and Realworld type checks passed on Node 22.20.0.
- T025: Updated `apps/docs/content/docs/cache.mdx` only. Other guides and migration notes remain outside this assignment.
- T026–T028: Guide include tests passed (4). Shared documentation, API generation, the remaining release checks and roadmap edits were excluded. No release approval.

## Dependencies & Execution Order

Setup → Foundation → US1 → US2 and US3 (serialize shared cache and test edits) → Polish. Serialize edits to shared files. Reuse the same anonymous variant (configured origin, locale, localized pathname and ordered query) for 020 refresh, 021 stream completion and 022 export. Invalidate by locale-neutral path across all variants.

## Parallel Example: User Story 1

After the story prerequisites, run T006 and T007 in parallel. They cover separate files. Finish all story tests before implementation.

## Parallel Example: User Story 2

After the story prerequisites, run T016 and T017 in parallel. They cover separate files. Finish all story tests before implementation.

## Parallel Example: User Story 3

After the story prerequisites, run T021 and T022 in parallel. They cover separate files. Finish all story tests before implementation.

## Implementation Strategy

**MVP**: Complete phases 1–3 and verify US1 independently. Serve prepared English and German feeds with live Metadata (FR-001–002, FR-004). This checkpoint is not release approval.

**Incremental delivery**: Follow the dependency order above. Run each independent test and repeat earlier checks after integration. Do not release until all P1 stories and privacy checks pass.
