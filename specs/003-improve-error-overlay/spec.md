# Feature Specification: Complete development Error overlay reports

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 5.3 (2.16). Help Conduit maintainers locate browser errors, review all current check failures and see late feed failures.
**Dependencies**: Roadmap 5.2 for streamed failures only. Browser locations and check reports are independent.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find the original error (Priority: P1)

As a Conduit maintainer, I want to open the line I wrote rather than search a transformed copy.

**Why this priority**: A wrong location sends the maintainer to unrelated code.

**Independent Test**: Cause a browser error at a known line in the Conduit article favorite control where the delivered line differs from the original.

**Acceptance Scenarios**:

1. **Given** the original location is available, **when** the maintainer activates Favorite and it fails, **then** the Error overlay identifies the original file and line and its link opens that line.
2. **Given** no original location is available, **when** the failure occurs, **then** the message remains visible and the report does not present an estimated line as original.

### User Story 2 - Track separate check failures (Priority: P1)

As a maintainer, I want to see what still needs repair after each edit.

**Why this priority**: Showing only the first problem hides work and can make a partial fix look complete.

**Independent Test**: Introduce one check error in Settings and one in the editor. Fix them one at a time.

**Acceptance Scenarios**:

1. **Given** both errors exist in one completed check, **when** a development page is already open or connects afterward, **then** both messages and locations are available together.
2. **Given** both errors are visible, **when** the Settings fix passes its next check, **then** only the editor error remains. **When** the editor fix passes, **then** no check errors remain.

### User Story 3 - See a failure after the feed starts (Priority: P2)

As a maintainer, I want to know why a feed failed even after its layout appeared.

**Why this priority**: A successful start can hide a later failure.

**Independent Test**: Fail the Global Feed after its Loading page arrives. Compare development and production visits.

**Acceptance Scenarios**:

1. **Given** the feed shell is visible in development, **when** the delayed feed fails unexpectedly, **then** the Error overlay reports that failure on the open page without a reload.
2. **Given** a production build, **when** the same failure occurs, **then** the reader receives only the normal public failure experience, with no development report in any part of the response.

### Edge Cases

- A check that finishes out of order cannot restore a corrected error. Clearing check errors does not erase unrelated browser failures.
- A missing article and a signed-out Settings redirect are expected results, not unexpected stream failures.
- Production must not send hidden diagnostic messages, source locations, stack traces or the development reporting controls, even on an initial failure.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: In development, the Error overlay MUST link browser failures to original files and lines when available and retain the error message when unavailable.
- **FR-002**: Each open or newly connected development page MUST show every distinct finding from the latest applicable completed check once, with its message and location.
- **FR-003**: A new check MUST remove corrected findings, retain unresolved ones and leave unrelated failure reports intact. Older results MUST NOT replace newer results.
- **FR-004**: Unexpected failures after the shell MUST reach the open development page without a reload. Expected missing pages and redirects MUST NOT trigger this report.
- **FR-005**: Production MUST NOT deliver development diagnostics or overlay controls on successful, failed or partially delivered pages.

### Key Entities

- **Check finding**: One issue with its message and source location in a particular check result.
- **Failure report**: A browser or page failure independent of the current list of check findings.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For a thrown browser error and a rejected browser operation with known origins, both links open the exact original line. One unmapped failure still shows its message.
- **SC-002**: An open page and a newly connected page each report 2, 1 and 0 check findings across the initial check and two fixes, with no stale or duplicate entries.
- **SC-003**: One late feed failure is visible without a reload in development. Neither of the two expected outcomes in Edge Cases opens a failure report.
- **SC-004**: Inspection of production deliveries for success, initial failure and late failure finds zero development reports, source traces or overlay controls.

## Assumptions

- Faults are deliberate test conditions. The existing public Error page and recovery behavior remain unchanged.
- This scope concerns local development feedback, not production monitoring or new check rules.
