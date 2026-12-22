# Specification Quality Checklist: Query operators on a Repository

**Purpose**: Check the scope and acceptance criteria before planning.
**Created**: 2026-12-21
**Feature**: [Specification](../spec.md)

## Content Quality

- [x] User value is clear: no lost views, no duplicate rows, and one way to write common queries.
- [x] All mandatory sections are complete.
- [x] The interface sketch is marked as direction only.

## Requirement Completeness

- [x] No open questions. The maintainer answered three on 2026-12-21.
- [x] Requirements specify observable outcomes.
- [x] Each story has acceptance scenarios and an independent test.
- [x] Edge cases cover empty lists, null, datetimes, `nocase` text, JSON and ignored rows.
- [x] Existing Repositories and their own queries keep working.
- [x] Deferred work names the module that owns it.

## Feature Readiness

- [x] FR-001 through FR-012 have acceptance scenarios or success criteria.
- [x] Each capability has a Conduit use, as the constitution requires. Ordering, limits, count and comparisons other than `in` get theirs in `api-pagination` and `api-filters`, as decided.

## Notes

Ready for planning.
