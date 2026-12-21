# Feature Specification: Shared realtime broker for Notifications

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 8.7. Keep the Conduit bell accurate when the Worker and web server run separately.
**Dependencies**: 8.6 (separate Worker). Select an opt-in shared broker during planning. Extends 1.15.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - See the current unread count (Priority: P1)

As a reader, I want the bell to change when a Worker creates a Notification, without reloading the page.

**Why this priority**: A reader connected to the web process cannot rely on updates confined to the Worker.

**Independent Test**: Enable shared delivery. Open Conduit as Ada with one unread item, Ben with three and a signed-out visitor. Keep the web process separate from the Worker.

**Acceptance Scenarios**:

1. **Given** both readers have open Server-Sent Events (SSE) streams, **when** the Worker creates one Notification for Ada, **then** Ada sees two unread without reloading, Ben stays at three and only Ada receives her update.
2. **Given** a signed-out visitor or Ben requests the stream for Ada, **when** Conduit checks access directly, **then** neither receives her count or Notification details; a signed-out visitor receives no private stream.
3. **Given** Ada signs out and Ben signs in on the same browser, **when** the Worker notifies Ada again, **then** Ben sees only his own count and no late update for Ada.

### User Story 2 - Recover missed changes (Priority: P1)

As a reader, I want the bell to agree with my inbox after a connection loss.

**Why this priority**: An update missed during an outage can leave a wrong count indefinitely.

**Independent Test**: Start Ada at one unread. Disconnect her stream, add two Notifications and mark one item read elsewhere. Reconnect without another publication. Repeat with shared delivery interrupted instead of the browser.

**Acceptance Scenarios**:

1. **Given** Ada missed those changes, **when** the connection returns, **then** the first synchronized count is two, matching the inbox without a reload or another Notification.
2. **Given** an older or duplicate update arrives after recovery, **when** Ada checks the bell, **then** it remains at two until the inbox changes.

### User Story 3 - Use local delivery by default (Priority: P2)

As a local operator, I want the bell to work without a separate broker.

**Why this priority**: Shared deployment must remain optional.

**Independent Test**: Start default single-process Conduit with no broker. Open two accounts and send one Notification to Ben.

**Acceptance Scenarios**:

1. **Given** the memory driver is active, **when** Ben receives one new item, **then** only his count rises by one and reconnect restores his inbox count.

### Edge Cases

- If all items are read during a disconnect, recovery shows zero rather than the previous count.
- A Session that expires before reconnect cannot reopen a private Channel. A shared delivery outage must not erase saved Notifications.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: With an opt-in shared broker, a Worker publication MUST update the intended recipient over SSE in a second process without a page reload.
- **FR-002**: Conduit MUST enforce current Session access to the recipient Channel on connection and reconnect. Signed-out visitors and other accounts MUST NOT receive private counts or content, including after account switches.
- **FR-003**: After browser or broker recovery the bell MUST reconcile with the current unread inbox count without another publication. Missed, duplicate or older updates MUST NOT change that result.
- **FR-004**: Conduit MUST retain the memory driver by default with the same recipient and reconnect behavior in one process, without an external service.

### Key Entities

- Notification: an inbox item for one account. The unread count is the number of unread items in that account’s inbox.
- Channel: the recipient-specific stream of updates. A shared broker carries updates between processes when enabled.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: One new item changes Ada from 1 to 2 with zero reloads. Ben remains at 3. Neither Ben nor the signed-out visitor receives any Ada update.
- **SC-002**: In both outage tests the first recovered count equals the inbox, including a repeat ending at zero. No additional publication is needed.
- **SC-003**: Both delivery modes pass recipient and reconnect checks. The default run requires zero external messaging services.

## Assumptions

- Planning must choose a broker that can carry updates between deployed processes. No provider is mandatory for local use.
- The saved inbox determines the count. Replaying each missed change, adding new transports and changing Mail delivery are outside scope.
