# Feature Specification: Crash-safe work with existing Jobs

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Done 2026-12-21
**Input**: Roadmap 9.6. Keep required work after a successful response even if Conduit stops before processing it.
**Start condition**: A task must survive a crash. Met 2026-12-21: the maintainer approved building 9.6, with the comment Notification as the durable task, one inbox entry per comment and author.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Know that accepted work survives (Priority: P1)

As a Conduit author, I want a required comment Notification to survive a restart.

**Why this priority**: Once the reader sees success, they should not have to submit the comment again.

**Independent Test**: Use a comment Notification as a test Job. Pause the Worker, post one comment, then stop Conduit immediately after success.

**Acceptance Scenarios**:

1. **Given** the Worker is paused, **when** the commenter receives success, **then** the Job is already queued and the author receives one Notification when processing resumes after restart.
2. **Given** the queue cannot accept the required Job, **when** the reader submits the comment, **then** Conduit reports that it could not confirm the work and does not report success.

### User Story 2 - Retry without repeating the result (Priority: P1)

As a recipient, I want a single inbox entry even if the Worker tries again.

**Why this priority**: A retry after a crash can repeat a result that already exists.

**Independent Test**: Start with one queued test Job. Interrupt processing before the inbox entry, then repeat separately after the entry exists but before completion is recorded.

**Acceptance Scenarios**:

1. **Given** the first attempt fails before delivery, **when** the Worker retries successfully, **then** the author sees one entry for the comment.
2. **Given** the inbox entry exists but completion is unconfirmed, **when** the Worker restarts and retries, **then** the same entry remains and the unread count increases only once.

### Edge Cases

- Two distinct comments with identical text must produce two entries. A repeated attempt for the same comment must not add another.
- If attempts run out, report the failed Job to the operator without claiming delivery. A failed best-effort article view count must not change the article response.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Conduit MUST enqueue required work as a Job in the existing queue before reporting success, without waiting for the Worker to finish.
- **FR-002**: If enqueueing fails, Conduit MUST withhold success and distinguish this failure from a completed request.
- **FR-003**: A Worker MUST resume unfinished Jobs after restart, retry temporary failures under the existing retry rules and expose exhausted failures to the operator.
- **FR-004**: Repeated attempts MUST produce at most one intended result per original event and recipient without merging distinct events.
- **FR-005**: After-work (after) MUST remain best-effort. It MUST NOT acquire automatic durability or a second queue.

### Key Entities

- Job: a unit of required work that a Worker can resume after interruption.
- Intended result: in this test, one inbox Notification for one comment and one author, independent of attempt count.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With processing paused, every successful test submission has a queued Job before the response. A refused enqueue yields zero success responses.
- **SC-002**: Across three interruptions (after response, before delivery and after delivery), each recovered run leaves exactly one entry and one unread increase without resubmission.
- **SC-003**: Two distinct comments produce two entries after retries. Exhausting attempts before delivery produces zero entries and one identifiable failed Job.
- **SC-004**: A failed best-effort view update leaves one readable article and zero new Jobs for that view.

## Assumptions

- The Notification illustrates an observable result, not a decision to change comment handling. Confirm the actual task and what counts as a duplicate before planning.
- Use the existing local Worker and queue. This does not promise a single attempt or change the reliability of ordinary view counts.

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17.
- Design: `Comments.create` saves the comment and dispatches `NotifyComment` in one transaction, so the Job is queued before success, and a refused enqueue rolls the comment back (the request fails). `notify(..., { key: 'comment:<id>' })` in `@sleekstack/notifications` adds no entry, count or mail the second time for a recipient (a `dedupe_key` column with a unique index, added to an older table on start). `after` stays best-effort; the view count is unchanged. No second queue.
- Notifications: 7 tests, including keyed delivery and the upgrade of a table made before keys. Conduit's `comments.test.ts`: the Job is queued before the create returns; a dropped queue table fails the request with no comment saved; a re-dispatched Job adds no second entry or mail; two comments with the same words give two entries; a Job out of attempts lands in `sleek_failed_jobs` with nothing delivered.
- Mail is sent only with a new inbox entry: a crash between the entry and the mail loses that mail rather than sending it twice, as decision.md allowed.
- Full Conduit runs: 633 passed, 5 optional broker cases skipped, and one failure: the Postgres case `creates and reads a tagged article…` in `postgres.test.ts`, whose Job and unread counts come out wrong under load (fewer Jobs run, or one extra unread). It is not new with 9.6: it has failed now and then since the first full runs with Postgres in this session (041), passes alone, and passed five runs in a row with 041's concurrency case skipped, but still failed once under the full suite with that case moved after it. Cause not found; left open.
