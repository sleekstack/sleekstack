---
description: 'Implementation tasks for Model constraints'
---

# Tasks: Model constraints

**Input**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/model-constraints.md) and [quickstart](quickstart.md).

## Phase 1: Setup

- [x] T001 Run the Model and Conduit checks in `specs/039-model-constraints/quickstart.md` on both Dialects and record the baseline.

## Phase 2: Foundational

- [x] T002 Test declaration of indexes and checks, their statics, unchanged Schemas, and defects for unknown fields, empty field lists and shared names in `packages/model/src/__tests__/model.test.ts`.
- [x] T003 Add `indexes` and `checks` to the Model options and statics in `packages/model/src/index.ts` per [data model](data-model.md#model-statics).

## Phase 3: User Story 3 - Declare, change and drop (P2, foundation for US1 and US2)

- [x] T004 [US3] Test snapshots with and without constraints, foreign key indexes and their coverage, DDL for new and existing tables, by-hand checks and indexed-column drops, and run the DDL on both Dialects, in `packages/model/src/__tests__/migrations.test.ts`.
- [x] T005 [US3] Implement the snapshot and diff rules in `packages/model/src/migrations.ts` per [R3](research.md#r3-foreign-key-indexes) and [R4](research.md#r4-diffing).
- [x] T006 [US3] Test and implement unique index conflict targets in `packages/model/src/__tests__/repository-operations.test.ts` and `packages/model/src/server.ts`.

## Phase 4: User Story 1 - Conduit's indexes and check (P1)

- [x] T007 [US1] Declare `articles_feed`, `articles_author` and `follows_check` in `apps/realworld/modules/shared/models.ts` and record them in `apps/realworld/modules/shared/services/migrations/models.json` as made by `0001`.
- [x] T008 [US1] Test that the migrated database lists the declared indexes and refuses a self-follow on both Dialects in `apps/realworld/test/models.test.ts`.

## Phase 5: User Story 2 - Foreign key indexes (P1)

- [x] T009 [US2] Run `sleekstack make:migration foreign_key_indexes` in `apps/realworld` to write `modules/shared/services/migrations/0009_foreign_key_indexes.ts` and update `models.json`.
- [x] T010 [US2] Test the six indexes in `apps/realworld/test/models.test.ts`, and a populated upgrade from `0008` on both Dialects in `apps/realworld/test/model-constraints-migration.test.ts`.

## Phase 6: Polish

- [x] T011 [P] Document Indexes and Checks in `apps/docs/content/docs/database.mdx` with `<include>`s of `models.ts` and `0009_foreign_key_indexes.ts`, update `README.md` and `CONTEXT.md`, regenerate the API reference.
- [x] T012 Run the release gates, record them in the quickstart, and mark Roadmap 12.2 and the capability map's 039 done.

## Dependencies

Phase 2 → Phase 3 → Phases 4 and 5 (5 after 4, since the baseline must be recorded first) → Phase 6.
