# Feature Specification: Multipart RPC and Form fallback

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 6.2 (extends 1.14 and 2.8). Let Conduit members change their avatar with or without JavaScript under the same Upload rules as Controllers.
**Dependencies**: Roadmap 6.1 (spec 009) for field errors after redirect.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Change my picture from Settings (Priority: P1)

As a Conduit member, I want to select a picture and save it even when scripts do not run.

**Why this priority**: Members need the same result from either submission path.

**Independent Test**: Start each run with a signed-in member and a known avatar. Save a different PNG from Settings with JavaScript enabled, then repeat from the same starting state with it disabled.

**Acceptance Scenarios**:

1. **Given** scripts run, **when** the member submits a valid image with a changed bio, **then** the profile shows the new picture and bio after reload.
2. **Given** scripts are off, **when** the member submits the same changes, **then** the browser returns to a local page and the reloaded profile shows the same changes once.
3. **Given** no new picture was selected, **when** the member edits only the bio, **then** the bio changes and the existing picture stays.

### User Story 2 - Recover from a failed Upload (Priority: P1)

As a member, I want to know why a picture failed without losing my previous one.

**Why this priority**: A rejected or interrupted upload must not leave a broken profile or unused files.

**Independent Test**: Give a member an existing avatar. Compare a disguised text file and an oversized image through Settings in both modes and the existing `/uploads` Controller. Inspect stored files after each attempt.

**Acceptance Scenarios**:

1. **Given** text named `photo.png`, **when** submitted as an image, **then** all three paths reject its contents. Settings identifies the image field, including after a Form fallback redirect.
2. **Given** a valid image one byte above the file limit or a request above the total body limit, **when** the excess arrives, **then** the upload stops, the member receives a size refusal and no partial file remains.
3. **Given** a transfer stops midway or saving the profile fails after receipt, **when** the attempt ends, **then** the original avatar still works and no new file remains.

### User Story 3 - Protect accounts and upload capacity (Priority: P1)

As a member, I want only authorized changes to my picture and a separate allowance from other members.

**Why this priority**: A second submission path must not bypass the existing protections.

**Independent Test**: Use two accounts and a signed-out browser. Alternate accepted attempts across the three paths for one account in a single Rate limit window.

**Acceptance Scenarios**:

1. **Given** no valid Session, a Cross-site write or an attempt to change another member's avatar, **when** a picture is submitted, **then** the server refuses the write and neither account nor its files change.
2. **Given** ten attempts for one member in the hour, **when** that member tries another path, **then** the eleventh attempt is refused with retry guidance. The second member can still upload and the first can retry in the next window.

### Edge Cases

- Accept a supported image exactly at the file limit if the whole request fits. Count text and multipart overhead toward the body limit even without a stated length.
- Reject malformed submissions, duplicate image parts and empty files on an explicit upload. An unselected optional picture is not a request to delete it.
- A rejected type counts toward the signed-in member's allowance. Changing paths cannot reset the count.
- On replacement, remove only the member's superseded upload after success. Never delete a linked picture or another member's file.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Multipart RPC (scripted submission), Form fallback and Controllers MUST share one Upload decoding contract. They MUST check declared fields and file contents before applying changes and preserve ordinary text submissions.
- **FR-002**: Conduit Settings MUST save a selected avatar with the member's other valid changes in either mode and retain the current avatar when no replacement is selected.
- **FR-003**: Avatar submissions MUST accept PNG, JPEG, GIF and WebP by their bytes, up to 1,048,576 bytes per image. They MUST enforce the configured total body limit while reading, independently of claimed type or length.
- **FR-004**: Invalid image submissions MUST return identifiable field errors in both modes. Size, access and Rate limit refusals MUST be distinguishable without reading message text. Redirects MUST NOT expose submitted values.
- **FR-005**: The server MUST enforce the current member's ownership, reject Cross-site writes and share the existing Rate limit of ten attempts per member per hour across all three paths.
- **FR-006**: Failed or interrupted changes MUST leave the previous profile intact and discard all files from that attempt. Successful replacement MUST preserve existing ownership checks when removing the previous upload.

### Key Entities

- **Upload**: A submitted file associated with a named field, a measured size and a type determined from its contents.
- **Avatar**: The member's current profile picture, distinct from a proposed replacement.
- **Rate limit**: One member's attempt count and reset time across submission paths.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All eight changes (four supported formats in two Settings modes) show the selected picture after reload. Both bio-only edits retain the old picture.
- **SC-002**: All three paths agree on acceptance at the limit and rejection of disguised text, an extra byte, an oversized request and duplicate pictures. Both Settings modes identify the invalid picture.
- **SC-003**: Across rejected, interrupted and failed saves, zero previous pictures are lost and zero new files remain. A successful replacement removes only the owned previous upload.
- **SC-004**: All three unauthorized cases result in zero writes. Attempt 11 is refused across paths while the second member's first attempt and the first member's next-window attempt succeed.

## Assumptions

- The existing avatar policy sets the file and attempt limits. The total request limit is separate and allows a valid maximum-size image with normal form fields.
- Controller acceptance means accepting the file, not editing the profile. Settings completes the profile change. Article covers and external Storage services are outside this item.
