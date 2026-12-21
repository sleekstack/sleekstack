# Tasks: Reviewable Drizzle Kit Migrations

## Phase 1: Setup

- [x] T001 Confirm 032 and the two schemas in `apps/realworld/modules/shared/services/article-schema.ts` against history through 0007.

## Phase 2: Foundation

- [x] T002 Add isolated fixture and command harness in `apps/realworld/test/article-migrations.test.ts` using temporary copies only.

## Phase 3: US1 (P1, MVP): review without application

Independent check: unchanged input writes nothing; one optional field produces only the expected SQL pair; unsafe edits fail.

- [x] T003 [US1] Run failing offline and refusal cases in `apps/realworld/test/article-migrations.test.ts`.
- [x] T004 [US1] Pin Kit in `apps/realworld/package.json` and `pnpm-lock.yaml`; capture `apps/realworld/drizzle/baseline.json` per data-model.md `Baseline.schemas`.
- [x] T005 [US1] Implement the offline comparison and staging in `apps/realworld/drizzle/generate.ts` per data-model.md `Proposal.column`, `Proposal.key`, `Proposal.sql`; expose db:generate in `apps/realworld/package.json`.

## Phase 4: US2 (P1): populated upgrade

Independent check: promote in a fixture, compare complete records and history after two boots and a second generation.

- [x] T006 [US2] Test populated generation, upgrade, new write, regeneration and replay in `apps/realworld/test/article-migrations.test.ts` before implementing the runner export.
- [x] T007 [US2] Emit the dialect-selecting Db Effect in `apps/realworld/drizzle/generate.ts` and exercise the file via migrationsFrom on SQLite and disposable Postgres.

## Phase 5: Verification

- [x] T008 [P] Document review, promotion and rejection in `apps/docs/content/docs/database.mdx`.
- [x] T009 Record scoped checks, cleanup and release gaps in `specs/035-generate-drizzle-migrations/quickstart.md`.

## Phase 6: Schema review follow-up

- [x] T010 [US1] Reproduce missing Kit metadata in `apps/realworld/test/article-migrations.test.ts` and check both migrated databases before generating a proposal.
- [x] T011 [US1] Align `apps/realworld/modules/shared/services/article-schema.ts` with 0001 through 0007 and compare a separate Kit candidate before replacing `apps/realworld/drizzle/baseline.json`.
- [x] T012 [US2] Verify no spurious DDL and populated upgrades, record limitations in `specs/035-generate-drizzle-migrations/research.md` and evidence in `specs/035-generate-drizzle-migrations/quickstart.md`.

## Dependencies and implementation strategy

Setup → fixture → US1 → US2 → verification. Write both story tests before their implementation. US1 can check independent dialect mismatches in separate fixtures. US2 can run SQLite and Postgres in parallel with separate storage. T008 can proceed alongside driver verification after the contract is stable. Keep the example out of the real Migration glob.
