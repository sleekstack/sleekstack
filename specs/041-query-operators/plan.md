# Implementation Plan: Query operators on a Repository

**Branch**: `develop` | **Spec Kit feature**: `041-query-operators` | **Date**: 2026-12-21 | **Spec**: [041](spec.md)

**Input**: [Roadmap 12.4](../../ROADMAP.md#phase-12-data-api-and-admin-completeness) and [capability map](../capability-map.md).

## Summary

Give the Repository factory comparison filters, ordering with a primary-key tie-breaker, limit and offset, `count`, insert-or-ignore, upsert, bulk inserts split under each Dialect's parameter limit, and increments. Every operation is a Kysely query run through the existing `run`, so field codecs, the `Db` transaction and camelCase names work as they do today. Conduit moves favoriting, following, Saved draft saves, cover retirement, tag saving and the view count onto these operations, and stops writing `onConflict`, `views + 1` and batch sizes itself.

## Technical Context

- **Language/version**: TypeScript `^5.8`, Node 22.20+, pnpm `11.1.3`.
- **Primary dependencies**: Effect `^4.2.1`, Kysely `0.29.9`, `@effect/sql-pg`, Node's `node:sqlite` (SQLite 3.50.4). No new package or dependency.
- **Storage**: SQLite by default, Postgres by configuration. No Migration: every conflict target Conduit uses is already a primary key or a unique field.
- **Testing**: Vitest 4. Package tests in `packages/model/src/__tests__` run on `:memory:` and `TEST_POSTGRES_URL`. Conduit tests run on both Dialects with `CONDUIT_TEST_POSTGRES_URL` and `CONDUIT_ARTICLE_TEST_POSTGRES_URL`.
- **Target platform**: Node, server only. `@sleekstack/model` stays driver-free in the browser; every new operation lives in `server.ts`.
- **Project type**: pnpm and Turbo monorepo. `@sleekstack/model` owns the operations. Conduit owns which tables get a Repository and the service-level transaction.
- **Performance goals**: Each operation is one statement per chunk. Favoriting, following, the draft save, cover retirement and the view count send the same number of statements as today. Saving tags sends one more read per publish, as the spec allows.
- **Constraints**: No change to the existing `filter`, `get`, `update`, `delete` and `create` calls (FR-012). No change to Conduit's REST answers. No read before a write.
- **Scope**: Operations on one table. No joins, relations, text search, JSON comparisons or other aggregates.

The design choices and rejected alternatives are in [research.md](research.md).

## Constitution Check

### Before Phase 0: pass, with one recorded deferral

- **I. Realworld first.** Conduit uses insert-or-ignore (favorite, follow, cover retire, tags), upsert (Saved draft), bulk insert (tags, article tags), increment (views) and the `in` filter (tag ids). Ordering, limit, offset, `count` and the other comparisons have no Conduit use here: Conduit's lists join other tables and stay in Kysely under capability-map decision 3. As the maintainer decided on 2026-12-21, they are built here with package tests and get their Conduit result in `api-pagination` (043) and `api-filters` (044), which depend on this module. 043's spec must name them in its acceptance tests.
- **II. One way per job.** Extend the Repository factory in `@sleekstack/model/server`. Own queries keep `this.run`. The new operations replace Conduit's own conflict and increment queries, so after this module there is one way to write each of them. TanStack has no counterpart for SQL Repositories.
- **III. Typed Effects.** Operations return Effects with `SqlError` in the error channel, as the defaults do. A refused value, an unknown conflict target or an oversized list is a defect before SQL.
- **IV. Local defaults.** SQLite stays the default. Its parameter limit was measured on the shipped `node:sqlite`.
- **V. Private data stays private.** No page, Loader or cache change. Favorites and follows keep their authorization in the Services.

### After Phase 1: pass for design

- The [contract](contracts/repository-operations.md) adds methods and an optional argument to existing ones. No new package import edge, file convention or Analyzer code.
- New Conduit Repositories (`FavoriteRepository`, `TagRepository`, `ArticleTagRepository`) each get a Layer File, so the server composes them as it does the others. `test/support.ts` adds them by hand.
- [Quickstart](quickstart.md) covers both Dialects. A skipped Postgres run does not satisfy SC-002 or SC-004. Update `database.mdx`, the README Repository table, the `CONTEXT.md` Repository entry and the generated API reference. No `upgrading.mdx` section: no app must change.

## Project Structure

### Documentation (this feature)

`specs/041-query-operators/`: [spec](spec.md), `plan.md`, [research](research.md), [data model](data-model.md), [contract](contracts/repository-operations.md) and [quickstart](quickstart.md). `/speckit-tasks` creates `tasks.md` next.

### Source code (repository root)

| Area                                                      | Paths and work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Filters, order, limit, count (FR-001–003, FR-009, FR-012) | `packages/model/src/server.ts`: widen `Where<M>` to accept a condition object per field, extend `matching` to build each comparison, and give `all` and `filter` an optional `{ orderBy, limit, offset }`. Add `count`. Split an oversized `in` list ([R3](research.md#r3-lists-longer-than-the-parameter-limit)). Type tests in `packages/model/src/__tests__/`.                                                                                                                                                                                                                                                                                    |
| Writes (FR-004–008, FR-010)                               | `packages/model/src/server.ts`: `create(values, { onConflict: 'ignore' })`, `createMany`, `upsert` and `increment`. Chunk by parameter limit inside `db.withTransaction`. Check conflict targets against `model.primaryKey` and unique columns.                                                                                                                                                                                                                                                                                                                                                                                                      |
| Model metadata                                            | `packages/model/src/index.ts`: no change expected. `columns[name].column.unique`, `.type` and `primaryKey` already hold what the operations check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Conduit (FR-011, SC-001–004)                              | `apps/realworld/modules/articles/services/`: add `favorite-repository.ts`, `tag-repository.ts`, `article-tag-repository.ts` with Layer Files. In `article-repository.ts` remove `favorite`, `unfavorite`, `replaceTags`, `incrementViews`. `articles.ts` saves tags through the three Repositories and calls `increment`. `draft-repository.ts` loses `upsert`; `drafts.ts` calls `upsert`. `cover-repository.ts` `retire` uses insert-or-ignore. `modules/identity/services/follow-repository.ts` loses `follow`; `identity.ts` calls `create` with ignore. `pruneTags` stays an own query (a subquery). Deleting an article reads its drafts' cover keys with an own select and retires them with the article's cover in one `createMany` with ignore, so deletion still sends two statements and no `onConflict` remains (SC-001). |
| Tests                                                     | `packages/model/src/__tests__/repository-operations.test.ts` (new). `apps/realworld/test`: concurrency for favorite, follow and views on Postgres; 0, 1 and 1,200 tags on both Dialects; `test/support.ts` wiring.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Docs                                                      | `apps/docs/content/docs/database.mdx` Repository section, README Repository table, `CONTEXT.md` Repository entry, `pnpm --filter docs generate:api`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

**Delivery order:** Filters and `count` first, since `in` is needed by tags. Then insert-or-ignore and upsert, moving favorite, follow, draft and cover onto them. Then `createMany` and the tag save. Then `increment`. Ordering, limit and offset last, with package tests only. Run the package checks after each slice and the Conduit checks after each Conduit move.

## Complexity Tracking

| Exception                                                                                                  | Why                                                                                          | Simpler alternative rejected because                                                             |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Ordering, limit, offset, `count` and comparisons other than `in` ship without a Conduit use in this module | `api-pagination` and `api-filters` build on them; the maintainer accepted this on 2026-12-21 | Building them in 043 would put Repository work in a `start` module and make 043 own two packages |
