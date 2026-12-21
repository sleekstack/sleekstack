# Feature Specification: One external Script in Conduit

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Conditional draft (blocked)
**Input**: Roadmap 9.4. Load a needed third-party script without delaying or breaking reading.
**Start condition**: Conduit needs a specific external script. No script, source or provider has been chosen.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Read before the script loads (Priority: P1)

As a Conduit reader, I want to read the feed and open articles without waiting for an external service.

**Why this priority**: Loading the same script twice can repeat its effect.

**Independent Test**: With a test script that records each start, delay page load on Home. Visit an article, a tag and Home in the same document.

**Acceptance Scenarios**:

1. **Given** Home is still loading, **when** the reader checks the feed, **then** articles remain readable and the browser has made no request for the script.
2. **Given** the document finishes loading, **when** the reader visits all three destinations and goes Back, **then** the script loads and starts only once in that document.

### User Story 2 - Continue when the source fails (Priority: P1)

As a reader, I want to keep using Conduit when the external script is unavailable.

**Why this priority**: An optional service must not control access to articles.

**Independent Test**: Open an article with a blocked source. Repeat with a failed download and a script that throws an error.

**Acceptance Scenarios**:

1. **Given** the intended source is allowed by the Content Security Policy (CSP), **when** a different unlisted source attempts to run, **then** the policy blocks that source and permits the intended script.
2. **Given** the intended script fails or never responds, **when** the reader opens a tag and returns to the article, **then** both pages work without waiting for a retry.

### Edge Cases

- If the first eligible page opens after document load, start once on that visit. Leaving before load must not start a script on an ineligible page.
- A full reload creates a new document with its own limit. Repeated visits after failure must not trigger repeated downloads.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Conduit MUST load no external script by default. Only the specified use on an eligible page may request it.
- **FR-002**: The browser MUST wait until page load completes. A server render MUST NOT execute or fetch the script.
- **FR-003**: Conduit MUST request the script at most once per document across visits, including after failure, and start it once on successful load.
- **FR-004**: The CSP MUST permit the required source without relaxing unrelated restrictions or allowing arbitrary sources.
- **FR-005**: Reading and navigation MUST remain available during delay, refusal, download failure and execution failure.

### Key Entities

- Eligible page: a page that needs the eventual script for its stated purpose.
- Document: one full page load including subsequent in-app visits up to the next full load.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: With the script enabled, the Home, article, tag and Back sequence produces zero early requests and one successful start. A full reload permits one more start.
- **SC-002**: With the feature off there are zero third-party script requests. With it on, the intended source runs and the unrelated test source runs zero times.
- **SC-003**: In all four failure or delay cases, the reader reaches the tag and returns to the article without a reload or a second download attempt.

## Assumptions

- The recording script is a test substitute only. Confirm the purpose, eligible pages, source permissions and data exposure before planning. Do not send private account or draft data as part of this integration.
- Use the existing Script behavior. A general script manager and changes to self-hosted fonts are outside scope.
