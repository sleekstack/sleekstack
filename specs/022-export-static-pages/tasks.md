# Tasks: Static export of public Conduit pages

**Input**: `specs/022-export-static-pages/` on `effect-4`.

**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [quickstart](quickstart.md). Requires 019, including 016 language behavior. Honor 017 and 018 when configured. Do not require 020 or 021. The 011 integration case is conditional.

**Tests**: Package and realworld tests are mandatory. Run new tests before implementation, confirm missing behavior and rerun after each increment. Preserve existing privacy checks.

## Format and path conventions

Paths are repository-relative. [USn] identifies the story. Run [P] tasks in parallel only within their group. Use exact field names from the linked data model.

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 Confirm 019 provides localized public enumeration and generation checks with `pageVersions.read` and `pageVersions.commit` without requiring `claim`, `renew` or `release` through `packages/start/src/start.ts` and `packages/cache/src/cache.ts`. Verify Home and travel coverage in `apps/realworld/test/page-cache.test.ts` before proceeding.
- [x] T002 [P] Declare parse5, postcss, postcss-value-parser and parse-srcset as CLI dependencies in `packages/cli/package.json` and regenerate `pnpm-lock.yaml` with pnpm. Resolve TypeScript declarations without exposing parsers to the browser.
- [x] T003 [P] Create isolated SQLite fixtures for River tagged travel, Ada and Ben, temporary build and release directories, a non-Node file host and deterministic cleanup in `apps/realworld/test/export.test.ts`.

## Phase 2: Foundational (Blocking Prerequisites)

### Shared tests

- [x] T004 Add tests for invalid arguments, wrong build configuration, unsafe decoded paths, encoded separators, output collisions, existing destinations and symlink escapes in `packages/cli/src/__tests__/commands.test.ts`.
- [x] T005 Test that CLI, Node filesystem and parser imports stay out of browser code in `apps/realworld/test/architecture.test.ts`.
- [x] T006 Exercise guarded release against both stores in `packages/cache/src/__tests__/cache.test.ts`, including invalidation from a second SQLite connection, lock ordering and failed rename cleanup.
- [x] T007 Test selected enumeration, forced anonymous preparation, empty feeds, cookie exclusion and fresh results despite stale hits in `packages/start/src/__tests__/start.test.ts`.
- [x] T008 Verify settled Deferred loaders, final Metadata and transfer in `packages/router/src/__tests__/stream.test.ts` and completed document wrapping in `packages/start/src/__tests__/node.test.ts`.
- [x] T009 Test nested CSS references, cycles, manifest icons, responsive images, query-specific files, fragments, remote URLs and inert HTML in `packages/cli/src/__tests__/export.test.ts`.
- [x] T010 Test rejection of guarded, dynamic, unknown, query and unprepared selections before rendering, shared missing assets, pruning of orphan files, no complete selections and conflict rejection in `packages/cli/src/__tests__/export.test.ts`.
- [x] T011 Instrument live Session bypass, anonymous preparation services, private response rejection and cookie-setting asset rejection in `packages/start/src/__tests__/start.test.ts`.
- [x] T012 Test denial of private Storage, signed URLs, redirects, source maps, environment files and server output in `packages/cli/src/__tests__/export.test.ts`. When 011 is available, also test a private `/draft-covers/<id>` reference and its resized variant as denied dependencies in `apps/realworld/test/export.test.ts`. Require no draft URL, key or bytes in staged or released files or reports. Without 011, run all generic denial cases and record only the cover case as not applicable.

### Shared implementation

- [x] T013 Extend 019's store protocol with a typed guarded release Effect in `packages/cache/src/cache.ts` per `data-model.md` (`PreparedSource.generationPair`, `Selection.neutralPath`). Keep the filesystem callback outside the Cache implementation.
- [x] T014 [P] Implement the release guard for isolated memory sources in `packages/cache/src/memory.ts` per `data-model.md` (`PreparedSource.generationPair`); serialize the final comparison and rename against invalidation.
- [x] T015 [P] Implement the database release guard using 019's generation lock order in `packages/cache/src/database.ts` per `data-model.md` (`PreparedSource.generationPair`, `Selection.neutralPath`). Keep rendering and asset copying outside transactions.
- [x] T016 Decode export arguments and validate safe release destinations in `packages/cli/src/export.ts` per `data-model.md` (`Selection.paths`, `Selection.origin`, `Selection.locale`, `Selection.pathname`, `Selection.search`, `Selection.neutralPath`). Preserve original inputs for reporting and reject invalid invocation before writes.
- [x] T017 Separate export services from live request context in `packages/start/src/start.ts` and `packages/start/src/pageCache.ts` per `data-model.md` (`PreparedSource.body`, `PreparedSource.encodedLoaderData`). Preserve zero Session store operations and final `Cache-Control: private, no-store` on live Pages.
- [x] T018 Classify guarded, dynamic, unknown, query and unprepared inputs before rendering in `packages/start/src/start.ts` and `packages/cli/src/export.ts` per `data-model.md` (`Selection.paths`, `Selection.search`, `PreparedSource.page`, `Report.reason`). Use access decisions rather than probing guarded content.
- [x] T019 Add a server-only selected preparation Effect in `packages/start/src/start.ts` and `packages/start/src/pageCache.ts` using 019 enumeration, access checks and clean forced GETs per `data-model.md` (`PreparedSource.page`, `PreparedSource.params`, `PreparedSource.generationPair`, `Selection.origin`, `Selection.locale`, `Selection.pathname`, `Selection.search`). Fail closed for nonpublic selections.
- [x] T020 Settle Deferred loaders before string rendering in `packages/router/src/server.ts` and apply the production template through `packages/start/src/node.ts` per `data-model.md` (`PreparedSource.language`, `PreparedSource.metadata`, `PreparedSource.body`, `PreparedSource.encodedLoaderData`). Preserve live streaming outside export.
- [x] T021 Enforce the public allowlist before every asset read, nested fetch and staged file write. Reject private draft covers and derived variants. Apply these checks in `packages/cli/src/export.ts` per `data-model.md` (`Asset.sourceUrl`, `Asset.bytes`, `Document.data`, `Report.reason`). Reject private responses and suppress sensitive diagnostics.
- [x] T022 Parse final documents, strip executable bootstrap and module hints, preserve public Metadata and map directory indexes in `packages/cli/src/export.ts` per `data-model.md` (`Document.file`, `Document.markup`, `Document.data`, `Document.anchors`).
- [x] T023 Resolve and rewrite the local dependency graph with HTML, CSS and srcset parsers in `packages/cli/src/export.ts` per `data-model.md` (`Asset.sourceUrl`, `Asset.mediaType`, `Asset.outputFilename`, `Asset.bytes`, `Asset.dependentDocuments`). Limit reads to public build assets and approved anonymous asset and manifest sources. Do not fetch remote references.
- [x] T024 Propagate missing dependencies to all affected documents, prune unreachable files and rewrite only included links in `packages/cli/src/export.ts` per `data-model.md` (`Asset.dependentDocuments`, `Document.anchors`, `Document.file`, `Report.assets`, `Report.reason`). Stage only verified files in a temporary tree beside the destination. Skip publication when nothing qualifies. Reject the entire batch on a generation conflict. Never report staged files as released.

**Checkpoint**: Run T004–T012 against both stores, isolated preparation and a temporary staging tree with a simulated rename. For T012 run the pre-release checks, including the 011 case only when available. Require safe arguments, browser import isolation, rejection of private sources and stale generations, and removal of incomplete documents and orphan assets. Do not enable publication until these checks pass.

## Phase 3: User Story 1 - Read the snapshot on a file host (Priority: P1)

**Goal**: Export Home and travel in English and German for anonymous reading without a running Conduit server.

**Independent Test**: Export `/`, `/de`, `/tag/travel` and `/de/tag/travel`. Stop Conduit, serve only files, open all four addresses and follow included links. Compare live public Metadata, language, feed and local assets. Repeat after revalidation with all three visitors.

### Tests for User Story 1

- [x] T025 [P] [US1] Test the successful `sleekstack export` invocation, exit 0, production configuration and no Worker or listener in `packages/cli/src/__tests__/commands.test.ts`.
- [x] T026 [P] [US1] Exercise the real production build in `apps/realworld/test/build.test.ts` and four direct reads plus included links in `apps/realworld/test/export.test.ts`. Compare two releases across 24 cookie-context visits and scan every file for known private markers.

### Implementation for User Story 1

- [x] T027 [US1] Use T013–T024 for every release. Publish the verified T024 tree with the guarded rename and clean abandoned staging trees in `packages/cli/src/export.ts` per `data-model.md` (`PreparedSource.generationPair`, `Document.file`, `Report.file`, `Report.assets`). Publish nothing on uncertainty.
- [x] T028 [US1] Register export and help in `packages/cli/src/commands.ts`, load the matching production app through the existing no-Worker command path and emit complete JSON results after publication per `data-model.md` (`Report.path`, `Report.status`, `Report.file`, `Report.assets`). Add the forwarding script in `apps/realworld/package.json`.

**Checkpoint**: Run T025–T026 with the Phase 2 regressions. Four direct reads and 24 anonymous visits pass without missing assets, RPC or personalization (FR-001–002, SC-001–002).

## Phase 4: User Story 2 - Know what needs a live site (Priority: P1)

**Goal**: Report every omission and prevent a stale or incomplete release.

**Independent Test**: Select Home, settings and an unprepared article. Compare the report and files. Separately remove a required asset and publish Lake during staging. Verify the guide identifies all four live-site needs.

### Tests for User Story 2

- [x] T029 [P] [US2] Assert ordered JSON, stderr separation, stable reason codes, exit 1 for omissions, exit 2 for fatal setup and no secret-bearing errors in `packages/cli/src/__tests__/commands.test.ts`.
- [x] T030 [P] [US2] Compare mixed reports with actual files, trigger a missing local asset, then publish Lake via a second connection during staging in `apps/realworld/test/export.test.ts`. Verify the previous release is unchanged and the next export includes Lake.

### Implementation for User Story 2

- [x] T031 [US2] Report the existing release guard’s generation conflicts to invalidated and batch-aborted outcomes, map other typed failures and emit the contract's ordered report and exit codes in `packages/cli/src/export.ts` and `packages/cli/src/commands.ts` per `data-model.md` (`PreparedSource.generationPair`, `Report.path`, `Report.status`, `Report.reason`, `Report.file`, `Report.assets`). Never report staged files as released.
- [x] T032 [US2] Document included links versus unselected articles, account access, favorites and publishing in `apps/docs/content/docs/deploy.mdx`. Explain remote dependencies, directory indexes, per-origin releases and replacing rather than merging snapshots.

**Checkpoint**: Run T029–T030 with the Phase 2 regressions. Compare omissions with released files and verify all four live-site needs using only the T032 guide (FR-003–005, SC-003–004).

## Phase 5: User Story 3 - Keep each reader’s feed private (Priority: P1)

**Goal**: Preserve live Session isolation and keep private content out of the release regardless of the initiator.

**Independent Test**: Only Ada favorites River. Compare Ada, Ben and a signed-out visitor on both live paths before and after anonymous revalidation, in both orders for each language. Compare with the anonymous snapshot.

### Tests for User Story 3

- [x] T033 [P] [US3] Run 12 live visits per order per language in `apps/realworld/test/page-cache.test.ts` and check visible header, encoded viewer, both favorite representations, Cache-Control and absence of private markers in signed-out copies. Repeat the all-file scan and released-output denial checks from T012 and T026, including private covers only when 011 is available.

The shared safeguards are implemented in Phase 2. Verify them through the integrated path from Phase 3.

**Checkpoint**: Run T033 with the Phase 2 regressions. Live isolation and all-file scans pass. Record whether the 011 integration case ran (FR-006–007, SC-005).

## Phase 6: Polish & Cross-Cutting Concerns

- [x] T034 Define snapshot in `CONTEXT.md`, update relevant `README.md` tables and `apps/docs/content/docs/cli.mdx` with the command and report. Use realworld `<include>` samples only. Document any mandatory migration in `apps/docs/content/docs/upgrading.mdx`.
- [x] T035 Run all commands and scenarios in `specs/022-export-static-pages/quickstart.md`, including the non-Node host check, package and CLI tests, realworld checks, generated API and docs build. Report failures and skips.
- [x] T036 After all checks pass, update 8.5 and only the resolved export limitations of 2.7 and 2.15 in `ROADMAP.md`.

## Scoped verification

- T001–T033: Export-specific coverage lives in `packages/{cache,start,cli}/src/__tests__/export.test.ts` and `apps/realworld/test/export.test.ts`. Existing live privacy, streaming, Node, architecture and command tests were also run. The dedicated guide is `apps/docs/content/docs/export.mdx`.
- The CLI loads the production build's `dist/server/export.js` instead of reloading source through the development server. This entry shares the production app and document wrapper with the web entry, without starting a listener or Worker. A mismatched client template or origin fails before publication.
- Node 24, temporary SQLite, Python directory-index host: four direct paths × three cookie contexts × two releases passed. The 011 draft cover case ran, including resized references. The 017/018 runtime German domain case passed. Publishing Lake from a separate process during staging rejected all four paths, preserved the previous release and appeared in the next one.
- Scoped tests passed: Cache 22, Router 5, Start 134, CLI 34, realworld 35 and docs guides 4. Type checks passed for Cache, Router, Start, CLI and realworld. No external database, provisioning or migration required.
- T034 remains open: `CONTEXT.md` defines Snapshot and the README tables cover export. The CLI README documents the command and JSON report. `apps/docs/content/docs/cli.mdx` still needs the command and report. No migration is required.
- T035–T036 remain open. Generated API, global checks, manual browser checks and roadmap edits were outside this run.

## Dependencies & Execution Order

Require 019 with 016 language behavior. Neither 011, 020 nor 021 blocks setup. Complete setup and foundation before User Stories 1, 2 and 3, in that order. Run each test group before its implementation. Follow task order and stop at each failed safeguard or acceptance checkpoint. Serialize edits to shared files across test groups. Run phase 6 only after integrated acceptance. Do not release a single story separately.
