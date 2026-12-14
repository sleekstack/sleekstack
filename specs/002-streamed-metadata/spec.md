# Feature Specification: Streamed Metadata and missing articles

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 5.2 (2.2). Finish a streamed Conduit article with the correct Metadata or missing page.
**Dependencies**: None.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Identify a delayed article (Priority: P1)

As a reader, I want the tab and sharing details to identify the article as soon as it arrives.

**Why this priority**: A generic site title can identify the wrong page when a reader shares it.

**Independent Test**: Delay a published article with a distinct title and description. Hold hydration (when the page becomes interactive) until after the stream ends.

**Acceptance Scenarios**:

1. **Given** a delayed article, **when** the first part of the page arrives, **then** the reader sees the layout and Loading page without waiting for the article.
2. **Given** hydration is still paused, **when** the article arrives, **then** it replaces the Loading page and the document has the same title, description, canonical address and Open Graph sharing details as an immediate visit.
3. **Given** the layout and article supply different titles, **when** hydration finishes, **then** only the article title remains and no other Metadata is duplicated.

### User Story 2 - Recognize a missing article (Priority: P1)

As a reader following an old link, I want a definite answer instead of a permanent loading message.

**Why this priority**: Readers need to know when waiting will not help.

**Independent Test**: Request a deleted article twice. Report it missing before sending the layout on one visit and after sending it on the other.

**Acceptance Scenarios**:

1. **Given** the article is known to be missing before the shell is sent, **when** Conduit answers, **then** it returns 404 with the missing page.
2. **Given** the shell has already arrived with status 200, **when** the article is reported missing, **then** the missing page replaces the Loading page before hydration, navigation remains usable and the status stays 200.

### Edge Cases

- Unrelated layout details survive a late article title. A repeated update for the same field leaves one effective value.
- A missing result supplies no article sharing details. A failed lookup that does not establish absence follows the Error page behavior instead.
- A late result for an abandoned document cannot change the active document's title.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A delayed article MUST allow the layout and Loading page to arrive first.
- **FR-002**: Conduit MUST apply late Head tags once when the article arrives, without waiting for hydration. Page values MUST replace corresponding layout values and preserve unrelated entries.
- **FR-003**: Hydration MUST preserve the completed document's Metadata without adding duplicates.
- **FR-004**: A missing article known before the shell MUST return 404 and the applicable missing page.
- **FR-005**: After headers are sent, a missing article MUST replace the fallback with the missing page in the same response, retain the sent status and omit article-specific Metadata.
- **FR-006**: Conduit MUST distinguish missing results from other failures and confine late changes to the originating document.

### Key Entities

- **Metadata**: The title, description, canonical address and sharing details for one Page, including inherited values.
- **Streamed page**: A document whose initial layout (shell) may arrive before the article outcome.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: During a two-second article delay the layout appears before the article. All four Metadata groups match the immediate visit before and after hydration, with zero extra entries.
- **SC-002**: Both missing visits end with one missing page and no loading message or article details. The early visit returns 404 and the late visit retains 200.
- **SC-003**: In separate failure and abandoned-visit trials, zero ordinary failures appear as missing articles and zero abandoned titles replace the current title.

## Assumptions

- Pausing hydration still permits streamed content to appear. The delay is a test condition.
- Existing article Metadata and missing-page rules define the expected content. Changing Shared page caching or adding development diagnostics is outside 5.2.
