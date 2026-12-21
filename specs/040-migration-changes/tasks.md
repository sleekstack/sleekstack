# Tasks: Migration changes

- [x] T001 Baseline: run the Model, Db, CLI and Conduit checks in `quickstart.md`.
- [x] T002 [US1] Test and implement text ↔ datetime changes in `packages/model/src/migrations.ts` and `__tests__/migrations.test.ts`, running the DDL on SQLite and Postgres.
- [x] T003 [US4] Test and implement `renames` in `migrationOf`.
- [x] T004 [US3] Test and implement `SLEEK_DB_MIGRATE`, `downsFrom`, `migrationStatus` and `rollback` in `packages/db/src` on both Dialects.
- [x] T005 [US2] [US3] [US4] Test and implement `--rename`, `down`, `--check`, `db:status` and `db:rollback` in `packages/cli/src/commands.ts` and `__tests__/commands.test.ts`.
- [x] T006 [US1] Declare the article dates as datetimes in `apps/realworld/modules/shared/models.ts`, send the list's `since` and `until` as timestamps in `modules/articles/services/articles.ts`, export `downs` from `modules/shared/services/db.ts`, and generate `0010_article_dates`.
- [x] T007 [US1] Test the populated upgrade, a failing date and rollback on both Dialects in `apps/realworld/test/article-dates-migration.test.ts`; update Migration counts in existing tests.
- [x] T008 [US2] Run `sleekstack make:migration --check` for Conduit in `.github/workflows/ci.yml`.
- [x] T009 Docs: `database.mdx`, CLI command list in the docs and `USAGE`, `CONTEXT.md`, API reference.
- [x] T010 Release gates, verification record, Roadmap 12.3 and capability map 040 done.
