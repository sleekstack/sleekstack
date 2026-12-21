# Feature Specification: Responsive images and AVIF

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 7.1. Give Conduit readers a cover that fits the page and their browser without changing how avatars load.
**Dependencies**: Roadmap 6.3, Article cover images (spec 011).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Read an article on different screens (Priority: P1)

As a Conduit reader, I want a narrow screen to load a smaller cover without losing detail on a wide screen.

**Why this priority**: A phone should not need the full original to show a narrow cover.

**Independent Test**: Open an article with a 1600 by 800 cover in fresh browsers at single density. Set the displayed cover width to 400 and 800 pixels, both available Image sizes.

**Acceptance Scenarios**:

1. **Given** a browser that supports AVIF and WebP, **when** it opens each view, **then** it receives the corresponding 400 or 800 pixel AVIF cover with the original proportions.
2. **Given** a browser that supports WebP but not AVIF, **when** it opens either view, **then** it receives the matching WebP cover without a broken image.
3. **Given** an uploaded author avatar beside the cover, **when** the page offers image choices, **then** only the cover lists widths and the avatar still offers 1x and 2x.

### User Story 2 - See the current cover (Priority: P1)

As an author, I want readers to see my published replacement in every size and format.

**Why this priority**: A saved copy can show an obsolete cover or reveal an unpublished edit.

**Independent Test**: Publish a blue cover. Request both widths in both formats twice. Stage a red cover, publish it, then remove it. Check each step as a second account and a signed-out reader.

**Acceptance Scenarios**:

1. **Given** four saved blue copies, **when** requests alternate between widths and formats, **then** each repeat reuses the matching copy, never another size or format.
2. **Given** the red edit is unpublished, **when** another reader opens the article or requests the edited image directly, **then** the article still shows blue and the edited image is inaccessible.
3. **Given** the author publishes red, **when** readers request all four combinations again, **then** only red is served. After removal, no old copy remains available.

### Edge Cases

- An article without a cover shows no empty image space and requests no cover.
- If the original is narrower than a requested width, do not enlarge it or advertise a width greater than the actual image.
- A request for the previous cover that finishes after replacement cannot restore the old copy. Deleting the article retires all its cover sizes.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Conduit MUST describe the cover's displayed width at each layout size with `sizes` and label available images with their actual pixel widths (width descriptors). It MUST preserve proportions and never enlarge the source.
- **FR-002**: Each offered width MUST support AVIF as the preferred format and WebP as the fallback.
- **FR-003**: The app MUST cache each published cover's Image sizes separately by width and format and reuse an unchanged matching copy.
- **FR-004**: Publication of a replacement, removal or article deletion MUST invalidate every prior width in both formats. Unpublished copies MUST remain accessible only to the author.
- **FR-005**: The app MUST omit absent covers and preserve the existing density descriptors for uploaded avatars and the existing behavior for linked avatars.

### Key Entities

- **Cover**: The article image, with a published version distinct from any pending edit.
- **Image size**: A copy of one source version at a specific width and format.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In all four screen and browser combinations in Story 1, the reader gets one cover at the expected width and format, with a 2:1 aspect ratio.
- **SC-002**: All four repeat requests reuse the correct blue copy. All four first requests after publication show red. Zero retired copies are available after removal or deletion.
- **SC-003**: Neither of the two non-author readers can retrieve any unpublished size. Both can read the uncovered article and see the author avatar at both densities.

## Assumptions

- The example widths are test conditions with normal browser image selection and no data-saving override. They do not prescribe site breakpoints.
- Item 6.3 owns editing and publication. This feature covers new requests, not images already displayed in an open tab. Resizing linked avatars belongs to 7.2.
