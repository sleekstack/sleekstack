# Feature Specification: API filters

**Feature Branch**: `develop` (existing branch, feature 044)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `api-filters` in the [capability map](../capability-map.md)

## Objective

A request could not order a list by a field, and nothing stopped a Controller that passed a query field to an `orderBy` from ordering by any column.

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: Declare filters in a new option or in the `list` hook's `query` type? → A: The `query` type, which already decodes them and which the analyzer already lists as OpenAPI parameters; a second declaration would have to agree with it. Conduit's tag, author, favorited and published-day filters are declared this way and are now checked in the OpenAPI document by a test.
- Q: Search? → A: Text search is out of scope for Repositories (041), so a search parameter is a filter field the hook reads; no separate option.
- Q: Ordering syntax? → A: `ordering=createdAt`, `-createdAt` for descending, several separated by commas; the Controller's `ordering` lists the allowed fields.

## Requirements

- **FR-001**: `readOrdering(query, allowed, fallback)` MUST read `query.ordering` and fail at `query.ordering` for an undeclared field.
- **FR-002**: A Collection Controller's `ordering` option MUST give the `list` hook `orderBy` and order the default list.
- **FR-003**: Conduit's `/api/articles` MUST accept `ordering` by `createdAt`, refuse other fields with 422, and list its filters and `ordering` as OpenAPI parameters.

## Success Criteria

- **SC-001**: An Action Set test orders the default list and refuses an undeclared field.
- **SC-002**: A Conduit REST test orders by `createdAt` both ways, refuses `title`, and finds `tag`, `author`, `favorited`, `since`, `until` and `ordering` in `/api/openapi.json`.
