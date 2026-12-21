# Feature Specification: Stale-while-revalidate for Shared pages

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 8.3. Let signed-out readers use a bounded older feed while one refresh runs.
**Dependencies**: None. Extends 2.7.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Read while the feed refreshes (Priority: P1)

As a signed-out reader, I want to read the last available Global Feed while Conduit checks for changes.

**Why this priority**: A busy feed should not make each reader wait for the same work.

**Independent Test**: Use a test clock. Prepare Home at second 0 with 60 seconds fresh and 30 seconds of stale use. Delay refresh and open Home ten times together at second 60.

**Acceptance Scenarios**:

1. **Given** a copy aged 59 seconds, **when** a reader opens Home, **then** the fresh feed appears without a refresh.
2. **Given** ten visits at second 60, **when** the refresh is still pending, **then** all ten receive the old feed before it finishes and only one refresh starts.
3. **Given** the refresh succeeds with a changed favorite count, **when** the next reader opens Home, **then** the new count appears and the fresh period starts at completion.

### User Story 2 - Stop using an obsolete feed (Priority: P1)

As an author, I want publication to take effect even when the previous feed is still refreshing.

**Why this priority**: A late result could hide a published article.

**Independent Test**: Use separate clock runs for failure and publication. Start with /tag/travel prepared at second 0 and 60 seconds of freshness followed by 30 seconds of stale use.

**Acceptance Scenarios**:

1. **Given** refresh fails at second 65, **when** a reader visits at 89 and a retry is delayed until after 90, **then** the first reader can see the old list, but a new visit at 90 waits for current content or sees an error.
2. **Given** an old refresh is pending at 70, **when** Ada publishes Lake tagged travel and the old refresh finishes last, **then** visits after publication never reuse the old list and the next successful feed includes Lake.

### User Story 3 - Keep each reader’s feed private (Priority: P1)

As a Conduit reader, I want my account and favorites to stay private when other people open the same page.

**Why this priority**: A public copy can reach every visitor.

**Independent Test**: Put River on / and /tag/travel. Only Ada favorites River. Open both paths as Ada, Ben and a signed-out visitor before and after anonymous revalidation. Repeat in reverse order and for each language in scope.

**Acceptance Scenarios**:

1. **Given** Ada and Ben have distinct Sessions, **when** each opens both live pages, **then** the header and encoded viewer identify only that reader, River is favorited only for Ada, and both responses are private, no-store without reading or changing the Shared page cache.
2. **Given** a signed-out visit follows each account, **when** the visitor opens both pages before and after revalidation, **then** the header offers sign-in, viewer is absent or null, favorited is false and neither the HTML nor encoded Loader data contains private account or Session values.

### Edge Cases

- Without a prior copy, wait for a current result. With no stale allowance, stop reuse at the fresh limit.
- A delay on Home must not prevent a tag refresh. An error or a response that sets a cookie cannot replace a public copy.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: A Shared page MUST allow a finite stale period after freshness ends, defaulting to zero. A fresh copy MUST NOT trigger refresh.
- **FR-002**: During that period concurrent signed-out visits MUST receive the previous eligible copy without waiting and start at most one simultaneous refresh per copy.
- **FR-003**: Conduit MUST replace the page and matching Loader data together only on a complete public success (status 200, no cookie set). Failure MUST permit retry without extending either deadline.
- **FR-004**: At or beyond hard expiry, or without a copy, the visitor MUST wait for a current result or see an error, never the expired page.
- **FR-005**: Explicit invalidation MUST immediately end stale reuse and prevent an older refresh from restoring that copy.
- **FR-006**: A request with a Session MUST bypass Shared page cache reads and writes and receive Cache-Control: private, no-store. Its header, viewer and favorited flags MUST match the current reader.
- **FR-007**: Revalidation MUST run without a Session. Shared HTML and encoded Loader data MUST match the signed-out visitor and exclude private data.

### Key Entities

- Stale period: the interval from the fresh deadline up to but excluding hard expiry. Both deadlines refer to the last successful preparation.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All 10 simultaneous visitors see content before the delayed refresh ends. Exactly one refresh starts and the first subsequent visit sees the updated count.
- **SC-002**: Across the 59, 60, 89 and 90 second checks, no reader receives an expired copy. A failed refresh adds zero seconds of reuse.
- **SC-003**: Zero visits after publication show the invalidated list, including after the older result returns.
- **SC-004**: All 12 live visits per language (2 paths × 3 visitors × 2 stages) show the expected header, viewer and favorite state in each visit order. Zero private values appear in public copies.

## Assumptions

- The 30-second allowance and group of ten are test conditions. The checks use English Home and travel. This item does not change first-render delivery.
