# Feature Specification: Resize linked avatars safely

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 7.2. Let Conduit operators resize linked avatars from approved public sources without giving profile owners unrestricted network access.
**Dependencies**: None. This extends the existing avatar behavior from 2.9.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Opt in to smaller linked avatars (Priority: P1)

As a Conduit operator, I want to choose which picture providers the site contacts on behalf of readers.

**Why this priority**: A profile owner can enter a link even when the operator has not agreed to fetch it.

**Independent Test**: Open a feed with one linked 512-pixel portrait and one uploaded portrait. Compare the default site with a site that explicitly allows the linked portrait's origin.

**Acceptance Scenarios**:

1. **Given** the default settings, **when** a reader opens the feed, **then** the linked picture retains its original link and Conduit makes no server request to the provider.
2. **Given** an approved public provider, **when** a reader requests a 64-pixel Image size, **then** Conduit supplies the corresponding 64-pixel portrait and the uploaded avatar still works locally.
3. **Given** an unlisted provider, **when** its picture appears on a profile or someone requests a resized copy directly, **then** Conduit never contacts it and the profile remains readable.

### User Story 2 - Keep private destinations out of reach (Priority: P1)

As an operator, I want the same restrictions to apply even if a provider changes the destination.

**Why this priority**: Approval for one public origin must not extend to another destination.

**Independent Test**: Use controlled Conduit profile links with recorded destinations. Compare a public image with a private destination and redirects to unapproved or private destinations.

**Acceptance Scenarios**:

1. **Given** an approved name that resolves to a private address, **when** Conduit tries to resize the avatar, **then** it makes no connection to that address.
2. **Given** an approved public origin that redirects to an unlisted origin or a local address, **when** a reader opens the profile, **then** the redirect stops before contact with the prohibited destination and no remote response content appears in the page.
3. **Given** a signed-in reader, **when** an approved provider receives a picture request, **then** it receives no Conduit credentials or Session information.

### User Story 3 - Read the feed when a provider fails (Priority: P2)

As a reader, I want to keep reading articles even when a linked picture cannot load.

**Why this priority**: One slow or oversized picture must not prevent use of the feed.

**Independent Test**: Set test limits of 2 MiB, 4 million pixels and 3 seconds. Exceed one limit at a time on an otherwise valid approved image.

**Acceptance Scenarios**:

1. **Given** a picture above either size limit, **when** it is requested, **then** Conduit stops processing it, supplies no partial picture and keeps the author's name and profile link usable.
2. **Given** a provider that stalls, **when** the total time limit expires, **then** the attempt ends. A later request for a valid picture can succeed.

### Edge Cases

- A different port, scheme or subdomain is a different origin. A malformed link or one containing credentials is ineligible.
- Refuse local, loopback, link-local and other non-public addresses in either address family, including mixed or changed address results. Never connect to an unchecked address.
- Missing or incorrect length information does not exempt a picture from limits. Reject invalid pictures and redirect loops. A redirect never restarts the time allowance.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Server fetching MUST be off by default. Enabling it MUST require explicit approval of each origin by scheme, host and port. Uploaded avatars MUST work without an external service.
- **FR-002**: Conduit MUST resize eligible linked avatars to supported Image sizes without enlarging smaller originals. It MUST NOT offer unrestricted fetching through direct requests.
- **FR-003**: Conduit MUST verify origin approval and public destination before every connection, including redirects. It MUST reject unsafe links, non-public destinations, secure-to-insecure redirects and loops before following them.
- **FR-004**: Conduit MUST NOT forward reader credentials, cookies or Session data to picture providers or return provider error bodies to readers.
- **FR-005**: Every enabled fetch MUST have finite limits on total response bytes, decoded pixels and elapsed time for the whole attempt. Exceeding any limit MUST stop the attempt and discard incomplete results.
- **FR-006**: A failed resize MUST leave the feed, author name and profile link usable without retrying the rejected destination from the reader's browser. A later valid attempt MUST remain possible.

### Key Entities

- **Linked avatar**: A profile picture identified by an external address rather than an upload.
- **Approved origin**: A provider address the operator permits, subject to destination and resource checks.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The default site makes zero server requests for linked pictures. With approval, a 512-pixel portrait produces a 64-pixel copy and a 32-pixel original stays at 32 pixels.
- **SC-002**: Across direct, redirected and changed-address cases, zero connections reach prohibited destinations. No approved provider receives either of two readers' sign-in details.
- **SC-003**: All three over-limit cases leave the author link usable and return no partial image. The stalled attempt ends at the three-second test deadline. One subsequent valid request succeeds.

## Assumptions

- The limits in Story 3 are test settings, not mandated production values. A valid image exactly at either size limit is eligible within the time budget.
- Existing direct browser links remain unchanged when the feature is off. Article covers, private provider sign-in and general remote file retrieval are outside 7.2.
