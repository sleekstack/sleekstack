---
description: 'Implementation tasks for query operators on a Repository'
---

# Tasks: Query operators on a Repository

**Input**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/repository-operations.md) and [quickstart](quickstart.md).

**Tests**: The spec requires package and Conduit tests on both Dialects. Write each slice's tests first and see the new cases fail before implementing. Keep existing tests in place.

## Format: `[ID] [P?] [Story?] Description`

Paths start at the repository root. `[P]` marks tasks that touch different files and wait on no unfinished task.

## Phase 1: Setup

- [x] T001 Build the workspace dependencies and run the Model and Conduit checks from `specs/041-query-operators/quickstart.md` against SQLite and a disposable Postgres; record baseline failures in the quickstart's verification record.

## Phase 2: Foundational (filters and count, needed by every story)

**Purpose**: The wider `Where<M>` and `count`, which the tag read and every later operation use.

- [x] T002 Write package tests for every comparison (`eq`, `ne`, `lt`, `lte`, `gt`, `gte`, `in`, `notIn`) on text, integer, datetime and `nocase` text, combined keys on one field, `null` with equality and `ne`, `in: []`, `notIn: []`, a JSON value shaped like a condition, `undefined` and an empty condition as defects, and `count`, on both Dialects, in `packages/model/src/__tests__/repository-operations.test.ts`; add type tests for unknown fields, ordering comparisons on JSON and boolean, and `lt: null`.
- [x] T003 Widen `Where<M>` and add `Condition` types in `packages/model/src/server.ts` per [contract](contracts/repository-operations.md#reads); extend `matching` to build each condition by the field's `column.type`, short-circuit `in: []` without SQL, and add `count(where?)` (FR-001, FR-003, FR-009, FR-012).
- [x] T004 Split an `in` list over the Dialect's parameter limit into slices for `filter` without options and `count`, and make an oversized `notIn` or an oversized `in` with options a defect, in `packages/model/src/server.ts` ([R3](research.md#r3-lists-longer-than-the-parameter-limit)); test 40,000 values on SQLite and 70,000 on Postgres in `packages/model/src/__tests__/repository-operations.test.ts`.

**Checkpoint**: Existing Model tests pass unchanged; new filter and count cases pass on both Dialects.

## Phase 3: User Story 1 - Write a row once, whoever gets there first (P1, MVP)

**Goal**: Insert-or-ignore and upsert in the package; favorite, follow, Saved draft and cover retirement on them in Conduit.

**Independent test**: Favorite, follow and retire a cover twice, at once and one after the other, on SQLite and Postgres; autosave a Saved draft many times.

### Tests for User Story 1

- [x] T005 [P] [US1] Test `create(values, { onConflict: 'ignore' })` on a primary-key and a unique-field conflict, `upsert` on a composite key, on a unique field, with `update`, and with a wrong target (defect), and insert-Schema refusal before SQL, on both Dialects, in `packages/model/src/__tests__/repository-operations.test.ts`.
- [x] T006 [P] [US1] Test two concurrent favorites, follows and cover retirements (one row each, no failure, the second follow not new and no notification) and repeated autosaves of one Saved draft, on both Dialects, in `apps/realworld/test/query-operators.test.ts`.

### Implementation for User Story 1

- [x] T007 [US1] Implement `create` with `{ onConflict: 'ignore' }` and `upsert(values, { conflict, update? })` in `packages/model/src/server.ts` per [R5](research.md#r5-insert-or-ignore-and-upsert-fr-004-fr-005) (FR-004, FR-005, FR-008).
- [x] T008 [US1] Add `FavoriteRepository` with its Layer File in `apps/realworld/modules/articles/services/favorite-repository.ts` and `favorite-repository.layer.ts`; remove `favorite` and `unfavorite` from `apps/realworld/modules/articles/services/article-repository.ts`; call `create` with ignore and `delete` from `apps/realworld/modules/articles/services/articles.ts`; add it to `apps/realworld/test/support.ts`.
- [x] T009 [US1] Remove `follow` from `apps/realworld/modules/identity/services/follow-repository.ts` and call `create` with ignore in `apps/realworld/modules/identity/services/identity.ts`.
- [x] T010 [US1] Remove `upsert` from `apps/realworld/modules/articles/services/draft-repository.ts` and call the Repository's `upsert` on `['authorId', 'target']` in `apps/realworld/modules/articles/services/drafts.ts`.
- [x] T011 [US1] Make `CoverRepository.retire` insert-or-ignore, replace `retireDrafts` with an own `draftCovers(articleId)` select, and retire an article's and its drafts' covers with one `createMany` with ignore through `Covers.retireArticle` in `apps/realworld/modules/articles/services/cover-repository.ts`, `covers.ts` and `articles.ts`.

**Checkpoint**: US1 tests pass on both Dialects; existing favorite, follow, draft and cover tests pass.

## Phase 4: User Story 2 - Count a view without losing one (P1)

**Goal**: `increment` in the package; the view count on it in Conduit.

**Independent test**: 100 concurrent increments of one article's views on both Dialects.

- [x] T012 [P] [US2] Test `increment` by 1 and -1, with no matching row, with an empty `where` and a non-integer amount (defects), and type tests for a text field, a foreign key and the identity key, in `packages/model/src/__tests__/repository-operations.test.ts`.
- [x] T013 [P] [US2] Test 100 concurrent view increments on both Dialects in `apps/realworld/test/query-operators.test.ts`.
- [x] T014 [US2] Implement `increment(where, amounts)` in `packages/model/src/server.ts` per [R6](research.md#r6-increment-fr-007-us2) (FR-007).
- [x] T015 [US2] Remove `incrementViews` from `apps/realworld/modules/articles/services/article-repository.ts` and call `increment({ id }, { views: 1 })` in `apps/realworld/modules/articles/services/articles.ts`.

## Phase 5: User Story 3 - Save any number of tags in one go (P2)

**Goal**: `createMany` in the package; tags saved through `TagRepository` and `ArticleTagRepository`.

**Independent test**: Publish with 0, 1 and 1,200 tags, 600 already stored, on both Dialects; update to a smaller set.

- [x] T016 [P] [US3] Test `createMany` with 0 rows (no query), more rows than one chunk, with ignore, and a failing row in the last chunk inside and outside a caller's transaction, on both Dialects, in `packages/model/src/__tests__/repository-operations.test.ts`.
- [x] T017 [P] [US3] Test publishing with 0, 1 and 1,200 tags (600 stored) and a smaller update on both Dialects in `apps/realworld/test/query-operators.test.ts`.
- [x] T018 [US3] Implement `createMany(rows, options?)` with chunks below the parameter limit inside `db.withTransaction` in `packages/model/src/server.ts` (FR-006).
- [x] T019 [US3] Add `TagRepository` and `ArticleTagRepository` with Layer Files in `apps/realworld/modules/articles/services/`; replace `replaceTags` in `article-repository.ts` with a tag save in `articles.ts` that uses `createMany`, the `in` filter, `delete` and `createMany`; add both to `apps/realworld/test/support.ts`.

## Phase 6: Ordering, limit and offset (package only, decided 2026-12-21)

- [x] T020 Test `orderBy` with the primary-key tie-breaker in both directions, two offset pages over equal values, `limit`/`offset` without `orderBy`, `offset` without `limit` on SQLite, invalid `limit`/`offset` (defects), unchanged SQL with no options, and ordering by JSON (type test) in `packages/model/src/__tests__/repository-operations.test.ts`.
- [x] T021 Implement `{ orderBy, limit, offset }` on `all` and `filter` in `packages/model/src/server.ts` per [R4](research.md#r4-ordering-limit-and-offset-fr-002-q3) (FR-002).

## Phase 7: Polish and release

- [x] T022 [P] Document the operations in `apps/docs/content/docs/database.mdx` with `<include>`s of the Conduit Repositories, update the Repository row in `README.md` and the Repository entry in `CONTEXT.md`, and run `pnpm --filter docs generate:api`.
- [x] T023 Check SC-001: `rg -n "onConflict|'\+'" apps/realworld/modules` finds nothing and no batch size remains in `articles.ts`.
- [x] T024 Run the release gates in `specs/041-query-operators/quickstart.md` on both Dialects, record the results in its verification record, and mark Roadmap 12.4 and the capability map's 041 done.

## Dependencies

- Phase 2 blocks every story. US1, US2 and US3 then touch different package methods but the same `server.ts`, so implement them in order; their tests can be written in parallel.
- US3's tag save needs the `in` filter from Phase 2.
- Phase 6 is independent of the stories. Phase 7 comes last.

## Parallel examples

- T005 and T006; T012 and T013; T016 and T017: package and Conduit tests of one story.
- T022 runs beside T023.

## Implementation strategy

MVP is Phase 2 plus US1: it removes four of the five own conflict queries. Then US2, US3 and Phase 6, running the package checks after each, and the Conduit checks after each Conduit move.
