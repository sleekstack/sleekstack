# Feature Specification: URL-matched Slot pages

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 5.6 (2.6). Show a tag-specific sidebar alongside the Conduit tag feed without changing article modal behavior.
**Dependencies**: Roadmap 5.1, Loading pages during browser navigation.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Open a tag with its sidebar (Priority: P1)

As a Conduit reader, I want the sidebar to identify the topic of the feed, even when I follow a bookmark.

**Why this priority**: Readers must see the same topic whether they start on Home or arrive from another site.

**Independent Test**: Publish an article tagged `travel`. Open `/tag/travel` directly in a fresh window and separately select `travel` on Home.

**Acceptance Scenarios**:

1. **Given** a fresh visit, **when** `/tag/travel` opens, **then** the initial page contains the travel feed and a sidebar naming `travel`, without a second navigation.
2. **Given** Home shows the default sidebar, **when** the reader selects `travel`, **then** the same tag feed and sidebar appear at `/tag/travel` instead of opening a modal or retaining the Home feed.

### User Story 2 - Restore the sidebar with history (Priority: P1)

As a reader, I want Back and Forward to restore the topic I chose.

**Why this priority**: A stale sidebar can misidentify the articles on screen.

**Independent Test**: Start on Home, visit `travel` and then `food`. Go Back twice and Forward once.

**Acceptance Scenarios**:

1. **Given** the food feed is visible after travel, **when** the reader goes Back, **then** both the feed and sidebar identify `travel`.
2. **Given** the reader returns to Home with Back, **when** Home appears, **then** the default sidebar replaces the tag sidebar. Forward restores `travel` in both places.

### User Story 3 - Open an article over Your Feed (Priority: P2)

As a signed-in reader, I want to inspect an article without losing my place in Your Feed.

**Why this priority**: A Slot that follows the address must not displace the existing Intercepting route.

**Independent Test**: Open an article from Your Feed, go Back, reopen it and reload the article address.

**Acceptance Scenarios**:

1. **Given** Your Feed, **when** the reader opens an article, **then** one article modal appears over the retained feed and Back closes it.
2. **Given** an open article modal, **when** the reader reloads, **then** the full article appears without a modal or retained feed.

### Edge Cases

- If the reader leaves a delayed tag visit for Home, the late result cannot replace the default sidebar or the Home feed.
- A matching tag with no articles still identifies its tag next to the empty feed. A query change alone does not select another tag.
- A Slot match alone cannot turn an unknown main address into a valid Page. A Slot outside the active layout cannot appear.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Within its active layout, a Slot MUST select a Page by the current path and its variable segments on direct load and browser navigation. The main Page MUST still follow the requested address.
- **FR-002**: Conduit MUST show the selected tag in its sidebar alongside the corresponding feed, including an empty feed. If neither an Intercepting route nor a Slot Page matches, the Slot MUST show its default when provided and otherwise remain empty. The main Page MUST still appear.
- **FR-003**: Back and Forward MUST restore the main Page and corresponding Slot together. A superseded visit MUST NOT change either region or dismiss the active Loading page.
- **FR-004**: A Slot MUST remain confined to its layout and MUST NOT create a standalone destination or override a missing main Page.
- **FR-005**: The existing Intercepting route MUST retain Your Feed on article open, close on Back and yield the full article on direct load or reload.

### Key Entities

- **Slot**: A named area of a layout with an optional default and optional Pages selected by address.
- **Intercepting route**: A destination shown over a retained Page for an eligible browser visit only.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Both direct and in-app visits to each of two tags show the correct sidebar and feed in all four cases, with one sidebar per visit.
- **SC-002**: The three history steps restore travel, default and travel in order. A delayed visit completed after Back causes zero changes to Home.
- **SC-003**: Opening, closing, reopening and reloading an article shows 1, 0, 1 and 0 modals respectively. Reload and a fresh direct visit both show the full article.
- **SC-004**: An empty tag, a query-only change and an unknown main address produce zero mismatches between the main result and the sidebar rules. With no matching Slot Page or default, both direct and in-app visits show the main Page and an empty Slot.

## Assumptions

- Home and the tag feeds share a sidebar. Your Feed is a separate signed-in context. The two tag names are test data.
- This scope does not add separate sidebar history, new access rules or new article opening modes.
