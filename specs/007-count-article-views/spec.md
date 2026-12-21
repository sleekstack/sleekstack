# Feature Specification: Count and display article views

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 5.7 (2.14). Show Conduit readers how often an article was opened without counting previews or editor visits.
**Dependencies**: None.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Read the count on a full article (Priority: P1)

As an author, I want the displayed count to reflect actual article visits, not the steps needed to open the page.

**Why this priority**: A single visit must not look like two readers opened the article.

**Independent Test**: Start with a published Conduit article at 12 views. Open its address once while signed out. Compare the total before and after the page becomes interactive without reopening it.

**Acceptance Scenarios**:

1. **Given** the article has 12 recorded views, **when** a reader opens it directly, **then** the full page shows a labeled view count and the recorded total reaches 13 after counting finishes.
2. **Given** the direct visit has counted once, **when** hydration finishes, **then** the total stays at 13.
3. **Given** a signed-in reader has opened the full article from the Global Feed, **when** they add a favorite, **then** the opening adds one view and the favorite adds none.

### User Story 2 - Count the open, not the hover (Priority: P1)

As a reader, I want to browse Your Feed without adding views to articles I never open.

**Why this priority**: Conduit can prepare an article before the reader decides to read it.

**Independent Test**: From Your Feed, hover over two articles with known totals. Open only the second in a modal and close it with Back.

**Acceptance Scenarios**:

1. **Given** both links have prepared their articles, **when** the reader moves away without opening either, **then** both totals remain unchanged.
2. **Given** a prepared article, **when** the reader opens its modal, **then** a labeled count appears and only this article gains one view. Back adds none.
3. **Given** a closed modal, **when** the reader deliberately opens the article again without hovering, **then** the new opening adds one further view.

### User Story 3 - Edit without adding views (Priority: P2)

As an author, I want to correct an article without changing its readership count.

**Why this priority**: Editing uses the same article but serves a different purpose.

**Independent Test**: Open `/editor/sample` directly as the author and separately follow Edit Article from an already counted article.

**Acceptance Scenarios**:

1. **Given** a known starting total, **when** the author loads the editor directly, **then** the total stays unchanged.
2. **Given** a completed article visit, **when** the author selects Edit Article and changes the title, **then** entering and using the editor adds no views.

### Edge Cases

- Show zero as a count, not a missing value. A newly recorded view need not appear until the next fresh reading of the count.
- Missing articles, failed opens and visits abandoned before the article appears add nothing. Two simultaneous successful opens by different readers add two.
- A counting failure does not prevent reading. Do not retain or show reader identities as part of the count.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The full article and its modal MUST show a labeled nonnegative total for that article, including zero. A fresh count MUST include all previously completed increments.
- **FR-002**: Conduit MUST request exactly one increment per successful opening, including direct visits, in-app full articles and modal opens, whether or not the content was prepared earlier. A successful increment MUST add exactly one view. Repeated notifications of the same opening MUST NOT request another increment.
- **FR-003**: Hover, preparation alone, editing, a failed or abandoned open and closing a modal MUST NOT add views.
- **FR-004**: Hydration and updates within the current visit MUST NOT add another view. A deliberate reopen or reload MUST count as a new opening.
- **FR-005**: Concurrent successful visits MUST contribute independently to the correct article's aggregate without collecting reader identities for counting.
- **FR-006**: Reading MUST NOT wait for a count increment to finish or fail because it failed.

### Key Entities

- **Article view**: One successful opening of an article for reading, not a unique person.
- **View count**: The existing article's cumulative number of recorded views, shared across reading modes.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: From 12 views, a direct visit and then a modal open produce totals of 13 and 14 after each settles. Both surfaces display a count and the next fresh reading includes the prior visit.
- **SC-002**: Ten hover-only previews, both editor entry paths, hydration, a favorite change and closing a modal contribute zero extra views.
- **SC-003**: Two simultaneous opens add exactly two to the target and zero to a control article. A separate reopen and reload each add one.
- **SC-004**: In both a delayed and a failed counting trial, the article remains readable before counting completes. Missing, failed and abandoned article visits add zero views.

## Assumptions

- Compare recorded totals without opening the article again. Test totals are starting conditions, not claims about live readership.
- The count measures recorded increments, not verified human reads. Conduit suppresses duplicates within one opening. Independent valid counting requests can each add a view, even without a page visit. A failed increment can leave the total unchanged.
- Existing totals are retained. Historical corrections, unique-reader analytics, live updates and recovery after a crash are outside 5.7.
