# Feature Specification: Model constraints

**Feature Branch**: `develop` (existing branch, feature 039)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `model-constraints` in the [capability map](../capability-map.md)
**Input**: Declare a table's indexes, unique sets of fields and database checks on its Model, and index each foreign key, so `sleekstack make:migration` writes them and a Conduit test finds them in the migrated database.

## Objective

A Model declares its columns, but not the indexes and checks around them. Conduit's `articles_feed` and `articles_author` indexes and the `follows` self-follow check exist only in the hand-written `0001_init.ts`, so nothing ties them to `ArticleModel` or `FollowModel`, and a generated Migration can neither add nor drop one. Most of Conduit's foreign keys have no index, so deleting a user or an article scans `comments`, `favorites` and `article_tags`.

## Clarifications

### Session 2026-12-21

The maintainer asked for this roadmap to run autonomously, so these answers were decided without a meeting and are open to revision.

- Q: How is a database check written: a typed expression or SQL text? → A: SQL text over column names, the same for both Dialects, as the app writes `CHECK` today. A typed builder for a few checks is not worth its surface.
- Q: Does every foreign key get an index, or only those an app asks for? → A: Every one, unless the primary key or a declared index already starts with its column. No opt-out until an app needs one.
- Q: Unique sets of fields have no Conduit use. Keep them? → A: Yes, as `unique: true` on a declared index: it is the same declaration and DDL. An `upsert` may conflict on a unique index's fields. Package tests only, as for ordering in 041.
- Q: Adding or dropping a check on an existing table? → A: Left to `byHand` on both Dialects: SQLite cannot alter a table's checks in place, and one Migration serves both.

## User Scenarios & Testing

### User Story 1 - Declare Conduit's indexes and checks on its Models (Priority: P1)

A developer reads `ArticleModel` and sees `articles_feed` and `articles_author`, and reads `FollowModel` and sees that nobody follows themself. The migrated database holds the same indexes and check.

**Why this priority**: It is the Conduit result the capability map names, and it puts the constraints where the next generated Migration can see them.

**Independent Test**: Migrate a fresh database on each Dialect and list each table's indexes; insert a self-follow.

**Acceptance Scenarios**:

1. **Given** a migrated database, **When** a test lists the indexes of `articles`, **Then** it finds `articles_feed` on `created_at DESC, id DESC` and `articles_author` on `author_id`, on SQLite and on Postgres.
2. **Given** a migrated database, **When** a user follows themself by a direct insert, **Then** the database refuses it on both Dialects.
3. **Given** the Models, **When** `models.test.ts` compares their snapshot with `models.json`, **Then** they agree, so no Model change is left without its Migration.

### User Story 2 - Index every foreign key (Priority: P1)

Deleting an article or a user finds its comments, favorites, tag links and drafts through an index.

**Why this priority**: Cascading deletes and Conduit's joins read these columns; without an index each one scans its table.

**Independent Test**: Run the generated Migration on a database at `0008` on each Dialect and list the indexes.

**Acceptance Scenarios**:

1. **Given** Conduit's Models, **When** `sleekstack make:migration foreign_key_indexes` runs, **Then** it writes one Migration that creates an index for `follows.followed_id`, `article_tags.tag_id`, `favorites.article_id`, `comments.article_id`, `comments.author_id` and `drafts.article_id`, and none for a column a primary key or declared index already starts with.
2. **Given** a populated database at `0008`, **When** that Migration runs, **Then** every row stays and the indexes exist on both Dialects.

### User Story 3 - Declare, change and drop indexes and checks from a Model (Priority: P2)

An app builder adds an index, a unique set of fields or a check to a Model, or removes one, and `make:migration` writes the statements.

**Independent Test**: Package tests of `snapshotOf` and `migrationOf`, and the generated DDL run on both Dialects.

**Acceptance Scenarios**:

1. **Given** a new table with indexes, a unique index and checks, **When** its Migration is generated, **Then** the checks are in its `CREATE TABLE` and the indexes follow it, and both run on SQLite and Postgres.
2. **Given** an existing table, **When** an index is added, removed or changed, **Then** the Migration creates, drops, or drops and recreates it.
3. **Given** an existing table, **When** a check is added or removed, **Then** the change is listed by hand and the Migration throws until it is written.
4. **Given** a unique index on two fields, **When** `upsert` conflicts on those fields, **Then** it updates the stored row; a non-unique index's fields are still a defect.

### Edge Cases

- An index names a field the Model lacks: a type error, and a defect when the Model is declared.
- Two indexes, or an index and a check, share a name in one Model: a defect when the Model is declared. Index names must be unique across tables on Postgres, so auto indexes are named `<table>_<column>_idx`.
- A foreign key that leads the primary key or a declared index gets no extra index.
- Dropping a column an index uses is left by hand: SQLite cannot drop an indexed column.
- A snapshot written before this feature has no `indexes` or `checks` and still loads.

## Requirements

### Functional Requirements

- **FR-001**: A Model MUST accept named indexes, each of one or more fields with an optional direction and an optional `unique`.
- **FR-002**: A Model MUST accept named database checks as SQL expressions over its columns.
- **FR-003**: `snapshotOf` MUST record each table's indexes, checks and an index for each foreign key not already covered, and a table without any MUST snapshot as before.
- **FR-004**: `migrationOf` MUST create a new table's checks and indexes, create, drop or recreate an existing table's indexes, and list check changes and drops of indexed columns as by hand.
- **FR-005**: `upsert` MUST accept a unique index's fields as its conflict target.
- **FR-006**: Conduit MUST declare `articles_feed`, `articles_author` and the follow check on its Models, record them in `models.json` as the baseline its first Migration made, and add one generated Migration for its foreign key indexes.
- **FR-007**: Declaring an index or check MUST NOT change a Model's row, insert or update Schemas.

### Key Entities

- **Index**: a name, its fields with directions, and whether it is unique. New `CONTEXT.md` term.
- **Check**: a name and an SQL expression the database enforces on every row. New `CONTEXT.md` term.

## Success Criteria

- **SC-001**: A Conduit test finds `articles_feed`, `articles_author` and every foreign key index in the migrated database on SQLite and Postgres, and a self-follow is refused on both.
- **SC-002**: The generated foreign key Migration runs on a populated database at `0008` on both Dialects without losing a row.
- **SC-003**: Package tests cover the snapshot, the DDL for new and existing tables, by-hand changes and a unique-index upsert, and run the DDL on both Dialects.
- **SC-004**: Every existing Model, Conduit and CLI test passes, changed only where a snapshot now holds an index.

## Testing Strategy

```sh
pnpm turbo run test typecheck --filter=@sleekstack/model...
pnpm turbo run test typecheck --filter=sleekstack
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

## Boundaries

- **Always**: keep `@sleekstack/model` driver-free; keep `models.json` the only record of what the Migrations made.
- **Ask first**: changing `0001_init.ts` or another existing Migration.
- **Never**: generate a statement SQLite would refuse; the change goes by hand instead.

## Out of Scope

- Partial and expression indexes, and checks written as typed expressions.
- Changing an existing column, renames and reversible Migrations: `migration-changes` (040).
- Deferred and named foreign key constraints.
