# Tasks: Evaluate Drizzle ORM with Effect 4

**Input**: `specs/032-evaluate-drizzle-effect/` on `effect-4`, 2026-12-13.

**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md). Roadmap 1.20 and 4.1 only.

**Tests**: Package and Conduit tests are required. Write each story's tests first and confirm they detect a missing or incorrect candidate. A failed trial is evidence, not permission to weaken an assertion.

## Format: `[ID] [P?] [Story] Description`

`[P]` marks independent work within the indicated group. Story labels map to the spec.

## Path Conventions

Paths start at the repository root. Model citations use the named entries in `data-model.md`, including spaces in prose labels and nested author fields. Keep trial changes in a disposable workspace. No production imports or adoption.

## Isolated run status

2026-12-15: T001 to T022 complete in a disposable archive. Both T007 probes and all 12 cases passed. [Decision and evidence](decision.md) includes the scratch diff, earlier failures, four optional skips, the serial verification run and cleanup. The job worker error remains a test isolation risk. Consider the builder only. No adoption or permanent dependency.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Verify the Node and pnpm baseline in `specs/032-evaluate-drizzle-effect/quickstart.md`. Use the quickstart wrappers for every run, including T007, T013, T018, T020 and T021. Clear both URLs for SQLite. Before each Postgres command require explicit confirmation of a fresh disposable local service and validate `TEST_POSTGRES_URL` and `CONDUIT_TEST_POSTGRES_URL` against the CI targets. Require distinct decoded database names, no query overrides or fragments. On failure do not launch the command. Run baselines serially and record skips.
- [X] T002 Initialize `specs/032-evaluate-drizzle-effect/decision.md` with 12 untested rows and baseline results. Use `data-model.md` fields `Decision record.revision`, `Decision record.package versions`, `Decision record.driver versions`, `Decision record.command`, `Decision record.fixture`, `Decision record.case key`, `Decision record.dialect`, `Decision record.read scenario`, `Decision record.write order`, `Decision record.outcome`. Omit credentials and tokens.
- [X] T003 Pin `drizzle-orm@0.45.4` as a trial-only dev dependency in `packages/db/package.json` and `apps/realworld/package.json`. Capture the temporary `pnpm-lock.yaml` delta and resolved Effect and driver versions for cleanup.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T004 [P] Add an import-boundary test in `apps/realworld/test/architecture.test.ts` that rejects Drizzle and trial-helper imports from production app and db sources. Exercise the rule with a forbidden sample.
- [X] T005 [P] Add a per-dialect `Drizzle probe` using the quickstart labels in `packages/db/src/__tests__/drizzle-trial.test.ts` for typed builder inference, native placeholders, parameter order, aliases and execution through the current Db. Fail if a proxy callback executes or a second client is required. On each driver, issue a Drizzle-built write inside `sql.withTransaction`, read it back with raw SQL in that transaction, force a typed rollback and verify the write is absent afterward on the same scoped Db.
- [X] T006 Implement the test-only statement boundary in `apps/realworld/test/drizzle-trial.ts`: define dialect tables, compile with `toSQL()` and pass bound statements to the supplied Db in the calling Effect. Map `data-model.md` identifiers `articles.id`, `articles.author_id`, `article_tags.article_id`, `article_tags.tag_id`, `tags.id`.
- [X] T007 Run T005 and the type checks from `specs/032-evaluate-drizzle-effect/quickstart.md` before either story. Require passing execution, transaction visibility and rollback checks per dialect. Record results in `specs/032-evaluate-drizzle-effect/decision.md`. Default both dialects to blocked. Enable only explicit passes in the trial suites using the quickstart dialect labels. For a failed or unrun probe, skip that dialect's story cases before setup through T020, including full verification, and mark its six cases untested with the reason. The probe does not count toward the matrix. Do not substitute raw SQL for candidate statements.

**Checkpoint:** Only verified dialects enter the story runs. If none qualify, record blocked cases and proceed to the decision and cleanup.

## Phase 3: User Story 1 - Compare article results (Priority: P1) MVP

**Goal**: Compare the typed author query to the current SQL (FR-001, SC-001).

**Independent Test**: Run only the `Drizzle trial` read cases for A and C on each database. Compare ordered full results and totals without using the write trial.

### Tests for User Story 1

- [X] T008 [P] [US1] Add `Drizzle trial read` select and count contract tests in `packages/db/src/__tests__/drizzle-trial.test.ts` for inferred fields, bound viewer and paging inputs, malformed rows and nullable values on both drivers.
- [X] T009 [P] [US1] Add sequential `Drizzle trial read` cases in `apps/realworld/test/postgres.test.ts`. Compare with `articles.list` on identical data. Assert expected membership, tie order, empty result and totals independently of parity. Report the first differing path and both values.

### Implementation for User Story 1

- [X] T010 [US1] Seed A, B and C, the follow, favorite, tagged and untagged rows and exclusion control in `apps/realworld/test/drizzle-trial.ts`. Bind each pair using `data-model.md` fields `Fixture.authors`, `Fixture.created_at`, `Fixture.viewer`, `Fixture.author`, `Fixture.limit`, `Fixture.offset`.
- [X] T011 [US1] Build independent typed author selects and pre-pagination counts in `apps/realworld/test/drizzle-trial.ts` using `data-model.md` fields `articles.created_at`, `articles.id`, `ArticleList.articles`, `ArticleList.articlesCount`. Preserve database order through comparison.
- [X] T012 [US1] Decode candidate rows against `apps/realworld/modules/articles/domain/model.ts` in `apps/realworld/test/drizzle-trial.ts` using `data-model.md` fields `Article.slug`, `Article.title`, `Article.description`, `Article.body`, `Article.createdAt`, `Article.updatedAt`, `Article.tagList`, `Article.favoritesCount`, `Article.favorited`, `Article.author`, `Article.author.username`, `Article.author.bio`, `Article.author.image`, `Article.author.following`. Do not cast away mismatches.
- [X] T013 [US1] Run T008 and T009 with verbose output. Populate the four read rows in `specs/032-evaluate-drizzle-effect/decision.md` using `data-model.md` fields `Decision record.expectation`, `Decision record.observation`, `Decision record.status`, `Decision record.evidence locator`, `Decision record.blocker`.

**Checkpoint:** Four exact matches establish read parity only. Missing or divergent results keep the gate closed.

## Phase 4: User Story 2 - Protect mixed writes (Priority: P1)

**Goal**: Test transaction sharing and make the downstream decision auditable (FR-002 to FR-004, SC-002 and SC-003).

**Independent Test**: Use fresh write fixtures without the candidate list reader. Run both orders with commit and forced failure on each driver. Inspect the Effect result and independent table reads after each transaction.

### Tests for User Story 2

- [X] T014 [P] [US2] Add `Drizzle trial write` transaction visibility and typed failure tests in `packages/db/src/__tests__/drizzle-trial.test.ts`. Distinguish the expected tag and case id from SQL errors, defects, interruption and timeout.
- [X] T015 [P] [US2] Add eight sequential `Drizzle trial write` cases in `apps/realworld/test/postgres.test.ts`. Assert initial, intermediate, inside and outside snapshots plus untouched controls. Keep setup and verification in one runner invocation per case.

### Implementation for User Story 2

- [X] T016 [US2] Create isolated write seeds and raw inspection queries in `apps/realworld/test/drizzle-trial.ts` using `data-model.md` fields `Write fixture.article`, `Write fixture.description`, `Write fixture.tag`, `Write fixture.links`, `article_tags.article_id`, `article_tags.tag_id`. Make either operation valid first.
- [X] T017 [US2] Execute the Drizzle description update and tagged SQL link insert in both orders inside one `sql.withTransaction` in `apps/realworld/test/drizzle-trial.ts`. Check both effects before committing or failing with `TrialRollback` and case id. Use `data-model.md` fields `Article.description`, `Write fixture.links`, `Decision record.write order`, `Decision record.outcome`.
- [X] T018 [US2] Inspect the typed result outside the transaction in `apps/realworld/test/postgres.test.ts`. Read persisted state afresh on the same scoped database, run T014 and T015, and log each result in `specs/032-evaluate-drizzle-effect/decision.md` per `data-model.md` fields `Decision record.failure tag`, `Decision record.expectation`, `Decision record.observation`, `Decision record.status`, `Decision record.evidence locator`, `Decision record.blocker`.
- [X] T019 [US2] Audit `specs/032-evaluate-drizzle-effect/decision.md` against a missing row, duplicate key, mismatched state and wrong tag. Derive `data-model.md` fields `Decision record.recommendation` and `Decision record.downstream gate`. Reject mismatches, mark missing proof incomplete, and retain SQL in either case. Only 4 exact reads, 8 correct writes and 4 confirmed typed failures can qualify 10.2 to 10.4 for consideration.

**Checkpoint:** The write evidence stands alone. The combined recommendation requires both stories or explicit blocked cases.

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T020 Use the guarded T020 commands in `specs/032-evaluate-drizzle-effect/quickstart.md`. Run focused cases only for T007 passes. Run full forced Turbo verification only if both dialects passed and the disposable database preflight succeeds. Otherwise skip full verification, record the blocker and run only safe type checks and `pnpm --filter realworld check` with both URLs cleared. Preserve sanitized logs and the trial diff with the evidence. Report every failure or skipped check in `specs/032-evaluate-drizzle-effect/decision.md`.
- [X] T021 Remove only trial wiring and dependencies from the disposable workspace, including changes to `packages/db/package.json`, `apps/realworld/package.json` and `pnpm-lock.yaml`. Repeat baseline checks and confirm production SQL, Migrations and local defaults remain unchanged.
- [X] T022 Finalize `specs/032-evaluate-drizzle-effect/decision.md` against `specs/032-evaluate-drizzle-effect/contracts/interface.md`. Verify all 12 unique keys, evidence links, blockers and cleanup results. State the tested builder boundary, not native driver support or rollout approval.

## Dependencies & Execution Order

**Graph:** Setup → Foundation → {US1 reads, US2 writes} → T019 combined review → Polish. T019 consumes T013 and T018 or explicit blocked entries. A blocked run still requires reporting and cleanup.

US1 and US2 use separate fixtures and oracles. Serialize edits to shared trial files and all destructive database runs. Within each story, confirm failing tests before implementing, then rerun the focused cases. Phase 9 and 10.5 do not block this work.

## Parallel Example: User Story 1

After T007, write T008 (db contract) alongside T009 (Conduit comparison). Join before T010.

## Parallel Example: User Story 2

After T007 and once the test files are free, write T014 (transaction contract) alongside T015 (Conduit matrix). Join before T016.

## Implementation Strategy

**MVP first:** Complete phases 1 to 3 and review the read evidence. Do not start adoption work.

**Incremental delivery:** Add the independent transaction matrix, review both sets of evidence and restore the baseline. A documented rejection can complete the evaluation. Missing evidence is never approval.
