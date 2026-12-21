# Feature Specification: API pagination

**Feature Branch**: `develop` (existing branch, feature 043)
**Created**: 2026-12-21
**Status**: Done 2026-12-21
**Module**: `api-pagination` in the [capability map](../capability-map.md)

## Objective

A Collection Controller's default `list` answers every row, so a large table is one unbounded response. Conduit parses `limit` and `offset` itself, with its own clamps and messages.

## Clarifications

### Session 2026-12-21

Decided while running the roadmap autonomously; open to revision.

- Q: Offset, page-number and cursor pages? → A: Offset pages now (`limit`, `offset`), the style RealWorld's API defines. Cursor pages move to a conditional module, `cursor-pages`, to start when a Conduit list needs one: the Infinite feed already shows no article twice when one is published while it scrolls, by skipping slugs it has listed, so cursor pages would only replace that client check, and its RPC page Schema and `Article` answer carry no stable cursor key. Page numbers are offsets a client computes.
- Q: Default page size? → A: 20 rows, at most 100, as Conduit already answers; a Controller's `page: { size, max }` changes them.
- Q: Does a custom `list` hook get a page? → A: Only when the definition sets `page`; then a non-numeric value fails at `query.limit` or `query.offset`. A repository's default list always pages.

## Requirements

- **FR-001**: `@sleekstack/start` MUST export `pageFields` (the query Schemas), `pageOf` (clamped page from decoded values), `readPage` (decode and clamp, failing at `query.*`) and `defaultPage`.
- **FR-002**: A Collection Controller's default list MUST answer one page and the count of every row; `page` MUST configure it and give a custom `list` hook `page`.
- **FR-003**: Conduit MUST read its list page with `pageFields` and `pageOf`, with unchanged REST and RPC answers.
- **FR-004**: The breaking change MUST have an `upgrading.mdx` section.

## Success Criteria

- **SC-001**: An Action Set test pages a repository's default list, clamps `limit`, and reports non-numeric values at their query field.
- **SC-002**: Conduit's article, REST and feed tests pass unchanged.
