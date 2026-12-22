# Feature Specification: OpenAPI summaries and error responses

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 6.4 (extends 1.19). Show Controller summaries and declared error responses in Conduit's OpenAPI document and readable reference.
**Dependencies**: None.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find the right article operation (Priority: P1)

As a developer connecting a reader to Conduit, I want to tell reading an article from updating it and know what a successful read returns.

**Why this priority**: The operations share an address but serve different purposes.

**Independent Test**: Choose a published article. Compare its Controller summaries, `/api/openapi.json` and `/api/docs` with the result of reading the article by slug.

**Acceptance Scenarios**:

1. **Given** the article Controller describes reading, updating and deleting, **when** the developer looks up `/api/articles/{slug}` in each reference, **then** each method has its own summary. Reading describes the viewer's article and updating explains the possible slug change.
2. **Given** an existing slug, **when** the developer sends GET, **then** the 200 response contains `article` with the requested slug and matches the success description in both references.

### User Story 2 - Distinguish a missing article from invalid edits (Priority: P1)

As a developer, I want to know whether to stop looking for an article or ask its author to correct a field.

**Why this priority**: The right recovery depends on the status and the fields in the response.

**Independent Test**: Request a known absent slug. Separately, as the owner of an existing article, submit a blank title. Compare each actual response with both references for its own method.

**Acceptance Scenarios**:

1. **Given** an absent slug, **when** GET returns 404, **then** both references describe an `errors` object with an `article` list of messages. The actual list contains `not found`.
2. **Given** a signed-in author and their article, **when** PUT supplies an empty title, **then** the 422 response contains messages under `errors.title`. Both references describe field names mapped to lists of messages and the article remains unchanged.
3. **Given** the same article, **when** an anonymous caller and a different member each try a valid update, **then** the documented 401 and 403 responses respectively match the actual refusals. Neither is listed as a declared failure of the public read.

### User Story 3 - Keep both references current (Priority: P2)

As a Conduit maintainer, I want one change to an operation's description or declared failures to reach both kinds of readers.

**Why this priority**: Separately maintained descriptions can disagree after a change.

**Independent Test**: In an isolated Conduit test, change only the article read summary and regenerate the reference. Repeat with the summary absent. Open the readable reference with JavaScript off.

**Acceptance Scenarios**:

1. **Given** revised summary text, **when** both references are refreshed, **then** both show the new text for GET only and retain the same response descriptions.
2. **Given** an operation without a summary, **when** the reference is refreshed, **then** the method, path and responses remain available without invented text or a neighboring method's description.

### Edge Cases

- Summaries can span lines and contain punctuation or markup. Keep their meaning as text and exclude parameter notes and private remarks.
- If two declared errors share a status, show that status once and retain every distinct public response shape.
- An operation without declared errors retains its success description. Do not copy errors from other operations or invent an unexpected failure.
- Shared descriptions must remain resolvable. A reader must not need scripts or access to private server details to understand a response.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each documented operation MUST use the summary from its own Controller JSDoc (the description attached to that method), when present. Missing summaries MUST NOT hide operations or produce invented descriptions.
- **FR-002**: For GET, PUT and DELETE on `/api/articles/{slug}`, the OpenAPI document MUST describe each declared error using Conduit's public status and response body, not internal failure details. Other operations MUST retain their existing response descriptions. Distinct outcomes sharing a status MUST remain distinguishable under one status entry.
- **FR-003**: The article read MUST document success and missing article responses. The update MUST include its declared 401, 403, 404 and 422 outcomes. Each error description MUST identify the public `errors` structure and applicable message lists.
- **FR-004**: `/api/openapi.json` and `/api/docs` MUST agree on method, path, summary, statuses and response shapes. The readable reference MUST provide these details without JavaScript.
- **FR-005**: Changes to summaries or to declared errors on the three selected operations MUST appear in both refreshed references without separate descriptions. Unaffected operations, existing inputs, success descriptions and actual request behavior MUST remain unchanged.

### Key Entities

- **Controller operation**: One method and path, its optional description, accepted input and declared outcomes.
- **Response description**: A public status and the possible contents of the answer for that operation.
- **OpenAPI document**: The published description of the operations also presented in Conduit's readable reference.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In both references, readers can distinguish all three article operations by their own descriptions. Changing or removing one summary changes zero unrelated entries.
- **SC-002**: For all five checks (successful read, missing article, blank title, signed-out edit and another member's edit), both references match the observed status and body structure, with zero mismatches.
- **SC-003**: Using the readable reference alone, a reader can identify the correct response to both a missing article and an invalid title: stop the lookup or correct the named field.
- **SC-004**: With two distinct declared failures sharing one status, both references retain two possible answers under one entry. Removing one declaration removes only that answer.

## Assumptions

- Existing Conduit response rules determine the public error shape. The blank-title case uses an otherwise valid author update, not malformed input or a read with an invented validation rule.
- The two-failure case is a package test. This item documents existing behavior; it does not add article operations, alter access rules or promise descriptions for undeclared failures.
