# Feature Specification: Separate Worker entry

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 8.6. Run Conduit background work independently of the built web server.
**Dependencies**: None. Extends 2.15 using existing Jobs, Schedule and Mail.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Resume welcome Mail after a restart (Priority: P1)

As an operator, I want to restart the Worker without stopping registrations or losing pending welcome Mail.

**Why this priority**: Registration must remain available when background work stops.

**Independent Test**: Start the built web server without a Worker. Register Ada. Start a separate Worker on the same database, stop it after delivery, register Ben and restart only the Worker.

**Acceptance Scenarios**:

1. **Given** only the web server running, **when** Ada registers, **then** Ada can sign in and open Home while her welcome Mail remains queued. A signed-out visitor can still read Home without seeing either account or any pending Mail. Advancing past a nightly tick with no Worker queues no cleanup.
2. **Given** Ada has received her Mail and the Worker stops, **when** Ben registers and the Worker restarts, **then** Ben receives his queued Mail, Ada gets no repeat and neither account receives the other message.

### User Story 2 - Run cleanup once per tick (Priority: P1)

As an operator, I want the nightly tag cleanup to run once even when Workers overlap.

**Why this priority**: A restart near a scheduled time must not queue duplicate cleanup Jobs.

**Independent Test**: Use two Workers against the same Conduit database with one unused tag and one tag on River. Advance through two nightly ticks and restart one Worker within the first tick.

**Acceptance Scenarios**:

1. **Given** both Workers see the same tick, **when** one restarts within that tick, **then** only one cleanup Job is queued and one successful cleanup removes the unused tag but retains the tag on River.
2. **Given** both Workers remain active, **when** the next tick arrives, **then** one new cleanup Job runs.

### User Story 3 - Keep the default deployment (Priority: P2)

As a local operator, I want the existing Docker start to handle web visits and Jobs together.

**Why this priority**: Small deployments should need no extra service.

**Independent Test**: Start Conduit with default Docker settings and register one account.

**Acceptance Scenarios**:

1. **Given** no split configuration, **when** registration succeeds, **then** one process serves Home and processes welcome Mail without a separate Worker.

### Edge Cases

- With an empty queue, the Worker waits for new work without opening a second website.
- A temporary Mail failure follows existing retry rules. Restarting must not lose a pending retry or resend an already completed Job.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Operators MUST be able to run the built web server alone and start or stop a separate Worker on the same database. Web-only mode MUST queue work without executing Jobs or scheduling cleanup.
- **FR-002**: The Worker MUST process pending welcome Mail and due retries after restart without reprocessing completed Jobs or changing recipients.
- **FR-003**: Active Workers MUST queue one nightly tag cleanup per Schedule tick across overlaps and restarts. Cleanup MUST retain tags still in use.
- **FR-004**: Default Docker startup MUST continue to serve Conduit and run the Worker in one process without additional services.

### Key Entities

- Job: queued work with a due time and completion state. Welcome Mail belongs to the registered account.
- Schedule tick: one due occurrence of nightly tag cleanup, shared by all Workers.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Both registrations succeed during Worker downtime. Zero messages leave while stopped. After both starts each account has exactly one welcome message, with zero web restarts.
- **SC-002**: Two ticks with two Workers produce exactly two cleanup Jobs, one per tick. The used tag survives both.
- **SC-003**: One default start serves Home and delivers one welcome message without a second process.

## Assumptions

- The split deployment opts into separate processes with access to the same persistent data. Default local operation remains unchanged.
- The restart test stops between Jobs. Delivery guarantees after an external mail provider accepts a message but before completion is recorded are outside 8.6.
