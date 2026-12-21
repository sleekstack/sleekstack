# Feature Specification: Drizzle article queries and editing

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Approved 2026-12-15 after the positive 032 trial and explicit adoption approval
**Input**: [Roadmap 10.2](../../ROADMAP.md#phase-10-server-orm-and-client-collections). Keep Conduit article searches and edits accurate as the article service adopts Drizzle.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Browse one author's work (Priority: P1)

As a reader, I want to page through an author's articles in the requested order without missing or repeating articles.

**Why this priority**: Filtering and ordering must apply to the complete selection before readers move between pages.

**Independent Test**: Give one author five articles, including two with equal sort values. Add another author's article. Read three pages of size two in each direction.

**Acceptance Scenarios**:

1. **Given** these articles, **when** the reader filters by author and sorts by publication date, **then** pages contain two, two and one matching articles in order, with consistent ties.
2. **Given** no remaining matches, **when** the next page is requested, **then** the result is empty.
3. **Given** a maintainer writing an article query, **when** they refer to an unknown column or supply a value of the wrong type, **then** the type check rejects each mistake before the query runs.

### User Story 2 - Change articles safely (Priority: P1)

As an author, I want to publish, revise and delete my own articles without exposing incomplete edits.

**Why this priority**: A change of query tools cannot weaken ownership rules or lose saved work.

**Independent Test**: Use two Conduit accounts. Create and read an article, change its title and tags, then delete it. Repeat the change with a failed tag write.

**Acceptance Scenarios**:

1. **Given** the author creates an article, **when** they read, edit and delete it through the article service, **then** each read reflects the last successful action and the deleted article is no longer available.
2. **Given** a different account, **when** it attempts an edit or deletion, **then** both actions are refused and the original stays intact.
3. **Given** a new or existing article, **when** saving its tags fails, **then** no new article appears and any previous article and tags remain unchanged.

### Edge Cases

- Sorting ties across a page boundary must not depend on the order in which the reader opens pages.
- A valid update that removes every tag is distinct from a failed tag save.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Article searches MUST support author filtering, stable sorting in both directions and pagination over the matching set.
- **FR-002**: Drizzle table definitions MUST determine valid fields and filter types. Unknown fields and incompatible values MUST fail type checking; valid queries MUST pass.
- **FR-003**: The existing article service MUST retain create, read, update and delete behavior, including author-only changes.
- **FR-004**: Article and tag changes MUST succeed or fail together on creation and update.

### Key Entities

- **Article**: A published work with an owner, publication date, text and zero or more tags.
- **Author selection**: The author, order and requested page that determine a reader's result.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Across both supported environments and both sort directions, each traversal shows all five expected articles exactly once, with no other author's articles.
- **SC-002**: Both invalid examples are rejected before use and the valid comparison is accepted.
- **SC-003**: An author completes the four actions in either environment. Zero unauthorized changes or partial saves persist across the refusal and failure scenarios.

## Assumptions

- Start only after a positive 10.1 decision. Run the same Conduit cases on SQLite and Postgres. Use unchanged data while comparing pages.
- No new reader controls, public search language, relation loading or Migration generation are required.
