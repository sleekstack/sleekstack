# Feature Specification: Evaluate TanStack DB for My articles

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft for evaluation
**Input**: [Roadmap 10.5](../../ROADMAP.md#phase-10-server-orm-and-client-collections) and [TanStack guidance](../../TANSTACK.md#phase-105-client-collections). Decide whether a live collection simplifies My articles without creating a second authority over articles.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See one consistent article (Priority: P1)

As a Conduit author, I want a saved change to appear everywhere I see that article during the same visit.

**Why this priority**: A stale title or duplicate article makes it unclear whether the edit succeeded.

**Independent Test**: Find one article in My articles, its article page and a feed. Edit the title, then revisit the three views without a manual reload.

**Acceptance Scenarios**:

1. **Given** an article in all three views, **when** the edit succeeds, **then** each view shows the new title for the same article without a duplicate.
2. **Given** a title filter or sort order, **when** the new title changes membership or position, **then** My articles reflects the new result and clearing the filter shows one updated row.

### User Story 2 - Recover a rejected deletion (Priority: P1)

As an author, I want a refused deletion to restore the article and explain which action failed.

**Why this priority**: A temporary removal must not look like permanent data loss.

**Independent Test**: Select two rows, allow one deletion and refuse the other. Compare the table, feed and article pages with the saved outcome.

**Acceptance Scenarios**:

1. **Given** a row disappears while deletion is pending, **when** deletion is refused, **then** it returns once with its selection and error, in the position allowed by the current sort and filter.
2. **Given** a mixed result, **when** the author revisits the views, **then** the successfully deleted article stays absent and the refused article remains available.

### User Story 3 - Decide whether to adopt (Priority: P2)

As a maintainer, I want a comparison with the existing My articles behavior before introducing a new dependency.

**Why this priority**: Matching behavior alone does not justify another way to manage the same article.

**Independent Test**: Compare the current and trial approaches on the same edits, filters, sorting, selections and deletions. Trace who owns article identity and each update.

**Acceptance Scenarios**:

1. **Given** both results, **when** the trial removes recurring work while preserving one Identity Map and all required behavior, **then** the reviewer can identify the simplification and recommend adoption.
2. **Given** duplicate ownership, an unresolved inconsistency or no demonstrated simplification, **when** the evaluation concludes, **then** record the reason and retain the phase 3 decision.

### Edge Cases

- If a filter hides the restored article, clearing it reveals exactly one copy.
- Switching accounts must not carry over another author's rows, selection or errors.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The evaluation MUST compare the existing My articles experience with a live collection using the existing Query client and model Record Adapters. Article changes MUST still go through the existing services.
- **FR-002**: All views of the same article MUST agree after an edit, with correct filtering and ordering and one Identity Map.
- **FR-003**: A refused deletion MUST restore only the refused article, retain its selection and show the error. A successful deletion MUST remain effective.
- **FR-004**: The comparison MUST verify that viewer-specific lists and actions remain separate across accounts.
- **FR-005**: The decision MUST list responsibilities removed, retained and added. Recommend adoption only if the trial removes work without equivalent replacement work, duplicate ownership or behavioral regressions.

### Key Entities

- **Article**: A single identified work shared by the author's table, feed and detail view.
- **My articles**: The signed-in author's selection of articles, including ordering, filters, selected rows and failed actions.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All three views show the accepted title without manual refresh, with zero stale or duplicate entries.
- **SC-002**: For a two-row deletion with one refusal, exactly one row returns with an explanation and can be retried. No selection or error crosses between two accounts.
- **SC-003**: One written comparison explains the decision. Approval requires at least one demonstrably eliminated maintenance task, no competing owner of article identity and no failed behavior checks.

## Assumptions

- Requires 3.3 only. This evaluation is independent of Phase 9 and the server ORM decision.
- Only My articles trials a collection. Other views verify consistency, not a broader rollout. SleekStack retains its public behavior and lifecycle. Server storage and Migrations do not change.
