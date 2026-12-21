# Feature Specification: Model relations

**Feature Branch**: `develop` (existing branch, feature 042)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `model-relations` in the [capability map](../capability-map.md)
**Input**: Declared relations in both directions and through a join table, loaded in a fixed number of queries.

## Objective

A Model declares its columns and indexes, but not how its rows relate to other tables. Conduit's article list loads each article's author with a join and its tags with a Dialect-specific JSON aggregate (`json_agg` on Postgres, `json_group_array` on SQLite) that it then parses. Every new list that needs related rows has to write that again.

## Clarifications

### Session 2026-12-21

The maintainer asked for this roadmap to run autonomously, so these answers were decided without a meeting and are open to revision.

- Q: Are relations loaded by joins or by one more query per relation? → A: One query per relation, keyed by an `in` list of the rows' keys. It works the same after any own query, keeps each related row a Model instance, and its count does not depend on the number of rows.
- Q: How does a caller ask for them? → A: `load(rows, ['author', 'tags'])` on the Repository, for rows from a default read or an own query, and `{ with: [...] }` on `all`, `filter` and `get`.
- Q: Counts across tables such as `favoritesCount`? → A: Out of scope; they stay in Kysely, as capability-map decision 3 says.
- Q: Conduit's list takes two reads today. Is four acceptable? → A: Yes: the capability map asks for the same number at any page size, and the Dialect-specific aggregate goes away.

## User Scenarios & Testing

### User Story 1 - Load an article page's authors and tags by declaration (Priority: P1)

**Acceptance Scenarios**:

1. **Given** pages of 1, 10 and 50 articles with shared and distinct authors, **When** the list loads, **Then** it sends the same number of statements for each, and every article has its author's profile and its sorted tags, as today.
2. **Given** `ArticleRepository`, **When** this module is done, **Then** its list query selects no author columns and no tag aggregate, and has no Dialect branch.
3. **Given** an article without tags, **Then** its `tagList` is `[]`.

### User Story 2 - Declare and load relations in both directions and through a join table (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a Model with a `one` relation, a `many` relation and a `through` relation, **When** `load` or `with` names them, **Then** each adds one query, and rows get a Model instance, `null`, or an array ordered by the related primary key.
2. **Given** no rows, **Then** no query is sent.
3. **Given** a relation name the Model does not declare, **Then** it fails the type check, and is a defect at run time.

## Requirements

- **FR-001**: A Repository MUST accept `relations`: `one(target, foreignKey)` (this row's key points at the target), `many(target, foreignKey)` (the target's key points at this row) and `through(join, from, to, target)`.
- **FR-002**: A Repository MUST load named relations for given rows in one query per relation (more only when an `in` list passes the parameter limit), keep each row's class, and type the added fields.
- **FR-003**: `all`, `filter` and `get` MUST accept `with`.
- **FR-004**: Conduit's article list and article page MUST load authors and tags with `load`, with unchanged REST answers and a constant statement count.

## Success Criteria

- **SC-001**: `article-relations.test.ts` sees the same statement count for 1, 3, 10 and 50 articles on both Dialects.
- **SC-002**: Package tests cover each relation kind, empty input, missing related rows and type errors on both Dialects.
- **SC-003**: Every existing test passes, changed only where a statement count or a row shape changes.

## Out of Scope

Nested relation loading (`author.followers`), counts and aggregates across tables, writing related rows (`nested-writes`, 046), relation filters.
