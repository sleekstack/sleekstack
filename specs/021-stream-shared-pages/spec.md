# Feature Specification: Stream the first Shared page render

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 8.4. Show the Conduit feed shell while the first article list loads.
**Dependencies**: 5.2 (streamed Metadata and missing pages), 8.3 (bounded stale reuse). Extends 2.7.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See Home before articles arrive (Priority: P1)

As a signed-out reader, I want to see the Conduit header and loading state while I wait for articles.

**Why this priority**: The first reader has no saved feed to read.

**Independent Test**: Clear the Home copy, hold the feed Loader, open Home directly and release River after the shell arrives.

**Acceptance Scenarios**:

1. **Given** a cold Home visit, **when** the Loader is still waiting, **then** the reader receives the header and feed loading state before any article result.
2. **Given** River arrives with its final Metadata, **when** the reader finishes loading and another visitor opens Home, **then** both see River once with matching Loader data and final Metadata once; the second uses the complete copy.

### User Story 2 - Keep incomplete feeds out of reuse (Priority: P1)

As a reader, I want a failed first visit to leave the next reader free to get a complete feed.

**Why this priority**: A saved fragment could leave later readers waiting forever.

**Independent Test**: Start each run with a cold travel tag. Interrupt delivery, fail the Loader or publish Lake before the old list finishes. Open the tag again. Repeat the delayed success test on this tag to compare it with Home.

**Acceptance Scenarios**:

1. **Given** only a shell has arrived, **when** delivery stops or the Loader fails, **then** no partial or failed copy is available and the next successful visit gets a complete list.
2. **Given** the old list is pending, **when** Lake is published with tag travel before that list finishes, **then** later visits include Lake even after the older stream ends.
3. **Given** a missing page is known, **when** the result arrives before or after the shell, **then** before delivery the reader gets a 404; after delivery the missing page replaces the fallback without changing the sent status; neither result is reused.

### User Story 3 - Keep each reader’s feed private (Priority: P1)

As a Conduit reader, I want my account and favorites to stay private when other people open the same page.

**Why this priority**: A public copy can reach every visitor.

**Independent Test**: Put River on / and /tag/travel. Only Ada favorites River. Open both paths as Ada, Ben and a signed-out visitor before and after anonymous revalidation. Repeat in reverse order and for each language in scope.

**Acceptance Scenarios**:

1. **Given** Ada and Ben have distinct Sessions, **when** each opens both live pages, **then** the header and encoded viewer identify only that reader, River is favorited only for Ada, and both responses are private, no-store without reading or changing the Shared page cache.
2. **Given** a signed-out visit follows each account, **when** the visitor opens both pages before and after revalidation, **then** the header offers sign-in, viewer is absent or null, favorited is false and neither the HTML nor encoded Loader data contains private account or Session values.

### Edge Cases

- A second visitor during delivery must never receive a stored shell as a finished page.
- A redirect or a response that sets a cookie cannot become a public copy even if delivery completes.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: On a cold signed-out visit Conduit MUST deliver the feed shell before a delayed Loader completes and replace the waiting state with the final result.
- **FR-002**: Conduit MUST make a successful public page available for reuse only after completion (status 200, no cookie set), together with matching encoded Loader data and final Metadata applied once.
- **FR-003**: Partial, interrupted, failed, missing, redirect and cookie-setting responses MUST NOT enter shared reuse. Missing pages MUST preserve the before-shell and after-shell outcomes of 5.2.
- **FR-004**: Explicit invalidation MUST block stale reuse and prevent an earlier stream from saving its result, even if delivery to the original visitor completes.
- **FR-005**: A request with a Session MUST bypass Shared page cache reads and writes and receive Cache-Control: private, no-store. Its header, viewer and favorited flags MUST match the current reader.
- **FR-006**: Revalidation MUST run without a Session. Shared HTML and encoded Loader data MUST match the signed-out visitor and exclude private data.

### Key Entities

- Shell: the header and waiting content received before the list. A complete copy includes the finished page and the data for that same visit.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On both cold paths the shell arrives before the delayed list. The next visit shows exactly one complete list with zero mismatched article records or duplicate Metadata tags.
- **SC-002**: Across interruption, failure, missing page before and after delivery, redirect and cookie-setting cases, zero results become reusable.
- **SC-003**: After publication, both visits (before and after the old stream ends) include Lake on the affected tag.
- **SC-004**: All 12 live visits per language (2 paths × 3 visitors × 2 stages) show the expected header, viewer and favorite state in each visit order. Zero private values appear in public copies.

## Assumptions

- Use English Home and travel with a controllable wait. Warm visits follow 8.3. Browser navigation loading behavior is outside this item.
