# Feature Specification: Migration changes

**Feature Branch**: `develop` (existing branch, feature 040)
**Created**: 2026-12-21
**Status**: Clarified 2026-12-21, ready for planning
**Module**: `migration-changes` in the [capability map](../capability-map.md)
**Input**: Generated column changes and renames, reversible Migrations, a status command, and a check that fails when Models and Migrations differ.

## Objective

`sleekstack make:migration` writes new tables, columns and indexes, but leaves every change to an existing column, and every rename, to hand-written SQL. A Migration cannot be undone, nothing reports which Migrations a database has run, and only Conduit's own `models.test.ts` notices a Model changed without a Migration. Conduit's article dates are still text, though its comment dates became datetimes in 038 by a hand-written Migration.

## Clarifications

### Session 2026-12-21

The maintainer asked for this roadmap to run autonomously, so these answers were decided without a meeting and are open to revision.

- Q: Which column changes does the generator write? → A: Between text and datetime, the change Conduit needs: Postgres converts the column type, and SQLite, which stores both as text, normalizes the values and fails on one that is not a datetime. Other changes stay by hand: SQLite would need a table rebuild that its foreign keys make unsafe inside a Migration.
- Q: How does the generator know a removed and an added column are a rename? → A: The developer says so: `make:migration <name> --rename <table>.<old>=<new>` or `--rename <old table>=<new table>`. A guess could drop data.
- Q: What reverses a Migration? → A: A generated Migration also exports `down`, the DDL from the new snapshot back to the old. `sleekstack db:rollback` runs the last applied Migration's `down` and forgets it. A Migration without `down`, or whose `down` has changes left by hand, refuses to roll back.
- Q: Migrations run when the app's Db Layer is built. How can a status show pending ones? → A: `SLEEK_DB_MIGRATE=false` builds `Db` without running them; `db:status` and `db:rollback` set it, as `jobs:work` sets `SLEEK_JOBS_WORKER`.
- Q: The drift check: a new command or part of `sleekstack check`? → A: `make:migration --check`, which writes nothing and exits 1 when the Models differ from `models.json`. CI runs it for Conduit. `sleekstack check` stays the analyzer's.

## User Scenarios & Testing

### User Story 1 - Turn article dates into datetimes, and back (Priority: P1)

Conduit declares `ArticleModel.createdAt` and `updatedAt` as datetimes. `make:migration article_dates` writes the conversion; on a populated database every REST date string stays the same. `db:rollback` turns the columns back into text with the same strings.

**Independent Test**: Seed a database at `0009` on each Dialect, migrate, compare the REST article dates, roll back, compare the stored strings.

**Acceptance Scenarios**:

1. **Given** articles with dates at `0009`, **When** `0010_article_dates` runs, **Then** `GET /api/articles` answers the same `createdAt` and `updatedAt` strings, and the Postgres columns are `timestamp(3) with time zone`.
2. **Given** an article whose stored date is not a datetime, **When** the Migration runs, **Then** it fails and leaves the database at `0009`.
3. **Given** a database at `0010`, **When** its `down` runs, **Then** the columns are text again with the same strings, and `0010` is no longer recorded.
4. **Given** the article list filters by a published day, **When** the dates are datetimes, **Then** the same articles match.

### User Story 2 - Fail CI when a Model changes without its Migration (Priority: P1)

**Acceptance Scenarios**:

1. **Given** Models that match `models.json`, **When** `sleekstack make:migration --check` runs, **Then** it exits 0 and writes nothing.
2. **Given** a Model changed without a Migration, **When** it runs, **Then** it exits 1 and names the changed tables. CI runs it for Conduit.

### User Story 3 - See and undo Migrations (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a database with some Migrations run, **When** `sleekstack db:status` runs, **Then** it lists each Migration as applied or pending, without running any.
2. **Given** an applied generated Migration, **When** `sleekstack db:rollback` runs, **Then** its `down` runs in a transaction and it is listed as pending. A Migration without `down` is refused, and nothing changes.

### User Story 4 - Rename a column or table (Priority: P3)

**Acceptance Scenarios**:

1. **Given** a renamed field and `--rename notes.body=text`, **When** the Migration is generated, **Then** it renames the column on both Dialects, keeping the rows, and `down` renames it back.
2. **Given** a rename without `--rename`, **Then** the change stays by hand as today.

### Edge Cases

- `down` of a Migration that created a table drops it; of one that added a column drops it; one that dropped a column adds it back empty, or by hand when it had no default.
- `--rename` naming a column or table the snapshot lacks is refused, and nothing is written.
- `db:status` on a database that never ran a Migration lists every one as pending.

## Requirements

- **FR-001**: `migrationOf` MUST write a change between text and datetime for both Dialects, and leave other column changes by hand.
- **FR-002**: `migrationOf` MUST accept renames of tables and columns and write them before other changes.
- **FR-003**: A generated Migration MUST export `down`, from the new snapshot to the old with renames reversed, which throws when it has changes by hand.
- **FR-004**: `@sleekstack/db` MUST report each Migration as applied or pending, and roll back the last applied one with its `down` in a transaction.
- **FR-005**: `SLEEK_DB_MIGRATE=false` MUST build `Db` without running Migrations.
- **FR-006**: `sleekstack db:status`, `db:rollback` and `make:migration --check` MUST exist, and `--rename` MUST be accepted by `make:migration`.
- **FR-007**: Conduit MUST store article dates as datetimes with an unchanged REST answer, and CI MUST run the check.

## Success Criteria

- **SC-001**: The populated upgrade and rollback of `0010` pass on SQLite and Postgres with identical REST date strings.
- **SC-002**: `make:migration --check` exits 1 on a changed Model in a CLI test and runs in CI.
- **SC-003**: Package tests cover the type conversion, renames, `down`, status and rollback on both Dialects.
- **SC-004**: Every existing test passes, changed only where a date or a Migration count changes.

## Boundaries

- **Ask first**: changing an existing Migration; a change to Conduit's REST answers.
- **Never**: generate a statement that drops data without the developer naming it.

## Out of Scope

- Other column type changes, nullability and default changes, and SQLite table rebuilds.
- Rolling back more than one Migration per command, and rollback of hand-written Migrations without `down`.
