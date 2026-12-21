# Feature Specification: Evaluate Drizzle ORM with Effect 4

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft for evaluation
**Input**: [Roadmap 10.1](../../ROADMAP.md#phase-10-server-orm-and-client-collections). Decide whether Drizzle can share the existing Db safely.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Compare article results (Priority: P1)

As a Conduit maintainer, I want evidence that switching how we read articles does not change what readers see.

**Why this priority**: An adoption decision requires a reliable comparison with the current results.

**Independent Test**: Compare the same typed article query with the existing SQL on identical data on SQLite and Postgres.

**Acceptance Scenarios**:

1. **Given** two authors and articles with and without tags, **when** both approaches list one author's articles, **then** the same articles, fields and ordering appear.
2. **Given** an author without articles, **when** both reads finish, **then** both return an empty list rather than an error.

### User Story 2 - Protect mixed writes (Priority: P1)

As an author, I want a failed publication to leave neither a partial article nor a stray tag change.

**Why this priority**: Existing and proposed writes must work together during any transition.

**Independent Test**: Save an article and its tag change together. Repeat with a forced failure after both writes, then inspect the saved state from a fresh read.

**Acceptance Scenarios**:

1. **Given** one Db transaction containing one Drizzle write and one raw SQL write, **when** it succeeds, **then** both changes persist together.
2. **Given** the same operation, **when** it fails before completion, **then** neither change persists and the caller can identify the expected failure by type without reading a message.
3. **Given** a mismatch on either database, **when** maintainers review the comparison, **then** the decision names the blocker, retains existing SQL and keeps 10.2–10.4 closed to implementation.

### Edge Cases

- Reverse the write order to expose a write that escapes the shared transaction.
- Missing evidence for one database is inconclusive, not approval.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The evaluation MUST compare a typed Conduit article read through the existing Db against the current SQL on both supported databases.
- **FR-002**: Mixed writes MUST commit or roll back together in either order. Effect MUST report the expected failure as a typed error.
- **FR-003**: The decision MUST record the cases, expected and actual outcomes per database, blockers and recommendation. Only complete passing evidence permits approval.
- **FR-004**: A negative or incomplete evaluation MUST leave the current article behavior and the default local setup unchanged.

### Key Entities

- **Article**: The author, article fields and tags compared across reads.
- **Decision record**: The evidence and verdict that govern the three dependent items.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Both supported environments produce zero differences across populated and empty comparisons.
- **SC-002**: In all eight write trials (two environments, two orders, two outcomes), both changes persist or neither does. All four failed trials identify the expected error.
- **SC-003**: A reviewer can determine from one decision record whether work may proceed and identify every failed or untested case. A documented rejection completes the evaluation, not adoption.

## Assumptions

- Requires 1.20 and 4.1. SQLite remains the default. Postgres evidence is mandatory for approval.
- This is a compatibility evaluation, not a rewrite, a new query engine or approval of a production rollout. Phase 9 is independent.
