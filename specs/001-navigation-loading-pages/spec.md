# Feature Specification: Loading pages during browser navigation

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 5.1. Show the nearest Loading page during browser navigation without losing the shared layout or letting an earlier visit replace a later one.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Know that the feed is loading (Priority: P1)

As a Conduit reader, I want to know that my selection took effect while I wait for articles. I want to keep using the site navigation.

**Why this priority**: Without feedback, the previous page can look unresponsive.

**Independent Test**: From an article, select Home with the Global Feed delayed. Observe the page before and after the articles arrive.

**Acceptance Scenarios**:

1. **Given** a delayed Global Feed, **when** the reader selects Home, **then** the header remains visible and usable, and “Loading…” replaces the article until the feed appears.
2. **Given** a tag page with no Loading page of its own, **when** the reader selects that tag and waits, **then** the nearest parent Loading page appears, followed by articles for that tag.
3. **Given** both a destination and its parent have Loading pages, **when** the destination is delayed, **then** only the destination's Loading page appears inside its layout.

### User Story 2 - Change destination while waiting (Priority: P1)

As a reader, I want my latest navigation to take priority even if an earlier page finishes later.

**Why this priority**: An old result can take the reader away from the page they chose.

**Independent Test**: Delay Home, return to the article with Back, then complete the Home request. Repeat with a failure.

**Acceptance Scenarios**:

1. **Given** Home is loading, **when** the reader goes Back, **then** the article returns and a late feed success or failure changes neither the article nor its address.
2. **Given** a tag page is loading, **when** the reader selects another destination, **then** the first result cannot dismiss the second Loading page or replace the second destination after it appears.

### User Story 3 - Recover from a failed visit (Priority: P2)

As a reader, I want a failed visit to end with an explanation and a way to continue.

**Why this priority**: A failed request must not leave the reader waiting indefinitely.

**Independent Test**: Fail a delayed feed visit, then restore access and retry.

**Acceptance Scenarios**:

1. **Given** the active feed visit fails, **when** the failure is known, **then** the applicable Error page replaces the Loading page and the reader can navigate away.
2. **Given** the Error page offers retry, **when** the reader retries and the feed succeeds, **then** the requested feed replaces the error without a full reload.

### Edge Cases

- If the destination is ready immediately, show it without an artificial wait.
- If no Loading page applies, keep the existing navigation behavior. Never borrow the previous page's Loading page.
- Hovering over a link without following it must leave the current page unchanged.
- Redirects and missing pages retain their normal outcomes. A signed-out visit to Settings still goes to login without displaying private content.
- When the reader visits A, then B, then A again, the first visit to A cannot complete the second one.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: For an in-app link, Back or Forward visit waiting on destination data, the app MUST show the nearest applicable Loading page before the data arrives. Search from the destination outward through its parents.
- **FR-002**: The app MUST keep the shared layout visible and its navigation usable. Only the waiting content area may show the Loading page.
- **FR-003**: The active visit MUST replace the Loading page with the requested content on success or the applicable Error page on failure. Retry MUST target the same destination.
- **FR-004**: A newer visit MUST take priority immediately. A superseded visit MUST NOT change the visible content, loading state, error, address or history, even if the reader revisits the same address.
- **FR-005**: The app MUST preserve existing behavior for immediately available pages, destinations without a Loading page, link previews, redirects, access checks and missing pages.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: In all four delayed visits (Home link, tag link, Back and Forward), a reader sees the applicable Loading page during a two-second wait and can use the header throughout.
- **SC-002**: In both the Home and tag visits, success shows the selected feed and failure shows an Error page. No loading message remains after either outcome.
- **SC-003**: Across three interruption sequences (Back, another link, and A to B to A), zero late successes or failures change the latest visit. Test each before and after the latest visit completes.
- **SC-004**: After a temporary failure, a reader can reach the requested feed with one successful retry and no full reload.

## Assumptions

- Conduit's Global Feed and tag pages provide the reference behavior. The two-second delay is a test condition, not a required wait.
- Existing Loading pages, Error pages and access rules determine what readers see. This feature adds no new visual design or stored data.
- Direct document loads, streamed responses, loading more articles within the same feed and new routing conventions are outside item 5.1.
