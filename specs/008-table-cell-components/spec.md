# Feature Specification: Table header and cell Components in My articles

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 5.8 (3.3). Support Components inside table headers and cells while retaining function renderers and valid table structure.
**Dependencies**: None.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Read a stable article table (Priority: P1)

As a signed-in Conduit author, I want each title, publication date and favorite count to stay under the correct heading as Settings becomes interactive.

**Why this priority**: Invalid rows can move content outside the table before the author can use it.

**Independent Test**: Open Settings directly with two published articles. Inspect My articles before and after hydration, when controls become active. Use a Component for the Title heading and each title link.

**Acceptance Scenarios**:

1. **Given** two articles with different dates and favorite counts, **when** the initial table arrives, **then** each title appears once in its own row beside its correct values and only cells sit directly under each row.
2. **Given** the initial table, **when** hydration completes, **then** no header, control or link moves outside its cell, disappears or appears twice. Each title link opens its own article.

### User Story 2 - Sort without losing selection (Priority: P1)

As an author, I want my selection to follow the article rather than its row position.

**Why this priority**: A selection attached to the wrong row risks deleting the wrong article.

**Independent Test**: Use three articles named `Alpha`, `Alpine` and `Beta` with distinct dates and favorite counts. Select `Alpha`, reverse title order and inspect the selection.

**Acceptance Scenarios**:

1. **Given** `Alpha` is selected, **when** the author sorts Title ascending and then descending, **then** the heading reports each direction, the order reverses and only `Alpha` remains selected.
2. **Given** no initial selection, **when** the author filters by `Al`, selects all shown rows and clears the filter, **then** only `Alpha` and `Alpine` are selected. Sorting Published or Favorites preserves both selections.

### User Story 3 - Keep existing columns working (Priority: P2)

As a Conduit maintainer, I want to change one column without rewriting the other columns.

**Why this priority**: Existing tables must continue to work when only some columns use Components.

**Independent Test**: Compare My articles using only existing function renderers with a version using Components for Title and functions for Published and Favorites.

**Acceptance Scenarios**:

1. **Given** the same articles, **when** the author sorts Favorites in either version, **then** both show the same values, direction and article order.
2. **Given** a mixed table, **when** the author selects a row and sorts Published, **then** the selected title, date and favorite count still belong to the same article.

### Edge Cases

- A filter with no matches leaves no selectable article rows. Clearing it restores one row per article without duplicate controls.
- Equal titles with different article addresses remain independently selectable. A refused bulk deletion keeps the affected article selected and shows its error.
- The table must be valid in the initial response as well as after the browser reads it. Browser repair of invalid rows is not a pass.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: My articles MUST demonstrate a header Component inside a header cell (`th`) and a data Component inside a data cell (`td`). Each row (`tr`) MUST have only cells as direct element children, with no extra wrapper.
- **FR-002**: Hydration MUST preserve the initial headings, row order, article values and link destinations without structural mismatches, lost controls or duplicates.
- **FR-003**: Title, Published and Favorites MUST sort in either direction and identify the active direction. Row contents and selection MUST follow article identity, not position or title text.
- **FR-004**: Title filtering and select-all MUST continue to operate on visible articles. A refused deletion MUST retain the failed selection and its error.
- **FR-005**: Existing function renderers MUST remain usable unchanged for headers and cells, alone or alongside Components, with equivalent content and interactions.

### Key Entities

- **My articles**: The signed-in author's table in Settings. Each row represents one article regardless of its position.
- **Column**: A heading and the corresponding value or control in each article row.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Before and after hydration, every row contains only direct cells, both title links open the intended articles and there are zero misplaced, missing or duplicated controls.
- **SC-002**: All six sorts (three columns in two directions) show the expected order and direction with zero changes to selected article identities.
- **SC-003**: Selecting all after filtering three articles to two selects exactly those two. A no-match filter offers zero rows and one refused deletion leaves the affected row selected with its error.
- **SC-004**: Function-only and mixed tables give identical values, order and selected articles for the same sort, filter and selection sequence.

## Assumptions

- Article names and counts are test data. Existing sorting, filtering, permissions and deletion rules define expected behavior.
- The scope is header and cell content, not a new table design, a change to bulk actions or a new paging model.
