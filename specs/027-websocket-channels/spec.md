# Feature Specification: Two-way Conduit Channels over WebSockets

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Conditional draft (blocked)
**Input**: Roadmap 9.3. Let authorized participants send and receive live updates across processes without changing the bell.
**Start condition**: A realworld feature needs two-way communication rather than server-sent events (SSE). The bell alone does not qualify.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Exchange updates within one Channel (Priority: P1)

As a Conduit participant, I want updates to reach only the people allowed in my Channel.

**Why this priority**: Both sending and receiving can expose private activity.

**Independent Test**: For a hypothetical article discussion, place two permitted readers on separate processes and a third reader outside the Channel. Use 8.7 for delivery.

**Acceptance Scenarios**:

1. **Given** two authorized readers connected to article A, **when** one sends a test message and the other replies, **then** each receives the other’s message on the open connection.
2. **Given** a reader permitted only in B or a signed-out visitor, **when** either tries to join or send to A directly, **then** neither receives A’s messages and A receives nothing from them.

### User Story 2 - Reconnect after losing access (Priority: P1)

As a reader, I want a lost connection to recover only while I still have access.

**Why this priority**: A reconnect must not restore revoked rights.

**Independent Test**: Disconnect a test reader and reconnect once with permission and once after logout. Check the Conduit bell separately.

**Acceptance Scenarios**:

1. **Given** a reader still permitted after a disconnect, **when** the reader reconnects and a peer sends one new message, **then** the reader receives it once and can reply.
2. **Given** a Session that ended during the interruption, **when** the reader reconnects, **then** Conduit refuses access until a new authorized sign-in.

### Edge Cases

- If permission ends while connected, reject the next send and withhold further messages. Reject malformed messages without delivery.
- After switching articles, updates for the abandoned Channel must not appear in the new one. Repeated reconnects must not multiply deliveries.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: An opted-in feature MUST support sending and receiving on the same live Channel connection.
- **FR-002**: The server MUST verify Session and Channel permission on join, send, delivery and reconnect, including direct requests. It MUST reject invalid messages.
- **FR-003**: Authorized peers on different processes MUST exchange updates using the shared delivery capability of 8.7 without crossing Channel boundaries.
- **FR-004**: A reconnect MUST restore only permitted Channels and deliver each subsequent test update once per active recipient.
- **FR-005**: The bell MUST continue to receive unread counts over SSE. Local operation MUST retain the in-memory default without a separate service.

### Key Entities

- Channel: a named topic with a defined audience.
- Participation: a reader’s current permission to send or receive on that topic.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In a two-process exchange, both messages reach the intended peer once. The unrelated reader and visitor receive zero messages.
- **SC-002**: After three reconnects, one new message produces one delivery per permitted reader. Revoked readers send and receive zero further messages.
- **SC-003**: In local and shared operation, one new follow increases the recipient’s bell count by one without opening a two-way connection for the bell.

## Assumptions

- The discussion is a test example only. Confirm the actual need and permissions before planning. Cross-process acceptance requires 8.7, including its broker decision.
- No chat product, message history or replay guarantee is proposed. The test measures new messages after reconnect.
