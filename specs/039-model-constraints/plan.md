# Implementation Plan: Model constraints

**Branch**: `develop` | **Spec Kit feature**: `039-model-constraints` | **Date**: 2026-12-21 | **Spec**: [039](spec.md)

## Summary

Models declare named indexes (optionally unique) and SQL checks. Snapshots record them and an index per uncovered foreign key; `migrationOf` writes their DDL for new tables and index changes on existing ones, and leaves check changes by hand. `upsert` accepts a unique index as its target. Conduit declares its two feed indexes and follow check, records them as its baseline, and gets one generated Migration for six foreign key indexes.

## Technical Context

- TypeScript `^5.8`, Node 22.20+, Effect `^4.2.1`, Kysely `0.29.9`. No new dependency.
- Storage: SQLite and Postgres; one new generated Conduit Migration (`0009`).
- Testing: Vitest on both Dialects (`TEST_POSTGRES_URL`, `CONDUIT_ARTICLE_TEST_POSTGRES_URL`, `CONDUIT_FIELD_TEST_POSTGRES_URL`).
- Owning package: `@sleekstack/model` (`index.ts`, `migrations.ts`, `server.ts`). The CLI writes whatever `migrationOf` returns and needs no change.

Design choices are in [research.md](research.md).

## Constitution Check

### Before Phase 0: pass

- **I. Realworld first.** Conduit declares `articles_feed`, `articles_author` and the follow check, and gets foreign key indexes from a generated Migration. Unique indexes have no Conduit use and ship with package tests, as decided on 2026-12-21.
- **II. One way per job.** Extend the Model and the existing generator; `0001` keeps making the old constraints, and `models.json` stays the record.
- **III. Typed Effects.** Field names are typed; a bad declaration is a defect when the Model is declared.
- **IV. Local defaults.** SQLite stays the default; nothing SQLite refuses is generated.
- **V. Private data stays private.** No data access changes.

### After Phase 1: pass

No new package edge, file convention or Analyzer code. Docs: `database.mdx` (Models and Migrations), README Model row, `CONTEXT.md` terms Index and Check. No `upgrading.mdx` section: an app's next `make:migration` adds its foreign key indexes, which needs no change to the app's code.

## Project Structure

| Area                                                              | Work                                                                                              |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `packages/model/src/index.ts`                                     | `indexes` and `checks` options and statics, validated at declaration (FR-001, FR-002, FR-007).    |
| `packages/model/src/migrations.ts`                                | Snapshot fields, foreign key indexes, DDL and by-hand rules (FR-003, FR-004).                     |
| `packages/model/src/server.ts`                                    | Unique index conflict targets (FR-005).                                                           |
| `packages/model/src/__tests__/`                                   | `migrations.test.ts`, `repository-operations.test.ts`, `model.test.ts`.                           |
| `apps/realworld/modules/shared/models.ts`, `services/migrations/` | Declarations, `models.json` baseline, generated `0009_foreign_key_indexes.ts` (FR-006).           |
| `apps/realworld/test/`                                            | `models.test.ts` index and check checks; `model-constraints-migration.test.ts` populated upgrade. |
| Docs                                                              | `database.mdx`, `README.md`, `CONTEXT.md`, generated API.                                         |

## Complexity Tracking

| Exception                            | Why                                                                      | Simpler alternative rejected because                               |
| ------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Unique indexes without a Conduit use | Same declaration as an index; `upsert` and later modules can target them | Leaving them out makes a second declaration later for the same DDL |
