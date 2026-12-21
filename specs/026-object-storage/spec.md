# Feature Specification: Optional S3-compatible Storage

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Shipped in a smaller form on 2026-12-21. See the roadmap 9.2 row and its decision: the S3 driver and test fake, without the preview signature, `StorageFailure` or retired-avatar table.
**Input**: Roadmap 9.2. Keep profile pictures and article covers available when Conduit cannot rely on local disk.
**Start condition**: A deployment needs object storage. No deployment need or provider is assumed.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Change a profile picture (Priority: P1)

As a Conduit member, I want my new avatar to replace the old one everywhere.

**Why this priority**: A replacement must not delete another member’s picture.

**Independent Test**: Run the same Settings changes on disk and with optional Storage. Give two members separate avatars.

**Acceptance Scenarios**:

1. **Given** A and B have avatars, **when** A replaces theirs and reloads a comment, **then** the comment shows A’s new avatar and only A’s old Upload and resized copies are gone.
2. **Given** a saved avatar, **when** a replacement fails before Settings saves, **then** the original still works and no partial replacement remains.

### User Story 2 - Control access to a cover (Priority: P1)

As an author, I want to review my cover privately before I publish.

**Why this priority**: An unpublished cover can disclose the subject of an article.

**Independent Test**: Use the cover flow from 6.3 with a published cover and an unpublished replacement. Advance time past the signed URL expiry.

**Acceptance Scenarios**:

1. **Given** a private replacement, **when** the author opens a valid signed URL and repeats at expiry, **then** only the first read succeeds and the public article retains its original cover.
2. **Given** a published replacement, **when** the author removes the cover and publishes again, **then** the article opens without a cover and the removed image and its resized copies are gone.

### Edge Cases

- Reject another account’s attempt to replace or delete an Upload. A guessed unsigned address must not expose a private cover.
- Reject an altered signed URL. Deleting an article removes its unreferenced cover but never an image still in use.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Disk MUST remain the default. Operators MUST be able to opt into S3-compatible Storage without changing how members use Settings or the editor.
- **FR-002**: Both choices MUST enforce the same ownership, type and size limits and preserve the previous image on failure without leaving partial files.
- **FR-003**: Only the author MUST be able to obtain a signed URL for a private cover. Storage MUST refuse unsigned, altered and expired access, including resized copies.
- **FR-004**: Publishing MUST switch the public cover only on success. A pending change MUST stay private.
- **FR-005**: Replacement, removal and article deletion MUST retire obsolete Uploads and resized copies only after success and only when no longer referenced.

### Key Entities

- Upload: an image owned by a member and used as an avatar or cover.
- Signed URL: permission to read one image until a specified time. It does not grant permission to modify it.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On both storage choices, all avatar and cover changes show the same images after reload. Zero other members’ images change.
- **SC-002**: For original and resized private covers, reads succeed just before expiry and fail at and after expiry. Zero unsigned or altered requests succeed.
- **SC-003**: After replacement, removal and article deletion, zero retired images remain readable. All three rejection cases (wrong owner, type or size) leave the saved image intact.

## Assumptions

- Cover acceptance depends on 6.3. It does not introduce covers here. Use separate test deployments, not a migration of existing files.
- Local use needs no external service. Public images remain public. Treat valid signed links as private and exclude them from Shared pages and exports.
