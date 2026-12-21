# Feature Specification: Article cover images

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 6.3 (extends 1.14 and 2.9). Let Conduit authors manage an optional cover in the editor without exposing unpublished changes.
**Dependencies**: Roadmap 6.2 (spec 010) for multipart Uploads.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Publish an article with or without a cover (Priority: P1)

As a Conduit author, I want to add an image when it helps readers and publish text alone when it does not.

**Why this priority**: Covers must work for new articles without making existing articles harder to read or edit.

**Independent Test**: Start with one existing text-only article. Publish one new article with a PNG and another without one. Open all three as a signed-out reader.

**Acceptance Scenarios**:

1. **Given** a new article with valid text, **when** its author selects a valid image and publishes, **then** the article Page shows that image after reload and the author's editor identifies the current cover.
2. **Given** a new or existing article without a cover, **when** the author publishes a text change, **then** readers see the updated text without a broken image or empty cover placeholder.
3. **Given** an article without a cover, **when** the author adds one and publishes, **then** the next reader sees it. A later text-only edit retains it.

### User Story 2 - Keep a proposed change private (Priority: P1)

As an author, I want to return to a Saved draft without letting readers see a proposed cover or remove my current one.

**Why this priority**: A private change can leak through an image address even if the editor itself is protected.

**Independent Test**: Give author A a published article with cover A and a Saved draft proposing cover B. Compare the editor, public article and direct image access as A, member B and a signed-out reader.

**Acceptance Scenarios**:

1. **Given** an autosaved replacement, **when** the author reopens the editor, **then** the proposed picture is available there but public article visits still show cover A, even for the author.
2. **Given** a private image address, **when** another member or a signed-out reader requests it directly, **then** neither receives its bytes. Public article data contains no private image reference.
3. **Given** another member or a signed-out visitor, **when** they attempt to add, replace, remove or publish a cover directly, **then** the server refuses the change and keeps both versions intact.
4. **Given** an autosaved removal, **when** the author returns to the editor, **then** it shows the pending removal while readers still see the published cover.

### User Story 3 - Replace or retire a cover (Priority: P2)

As an author, I want a successful change to retire the old picture without losing it if publication fails.

**Why this priority**: Replaced images should not remain available after their article stops using them.

**Independent Test**: Start each case with an article and its own cover. Record the original image address. Separately publish a replacement, publish removal, fail a change and delete the article. Keep another author's cover as a control.

**Acceptance Scenarios**:

1. **Given** a published cover, **when** the author publishes a replacement or removal, **then** a fresh visit shows only the new cover or none. The retired image and its Image sizes are no longer available from Conduit.
2. **Given** an invalid upload or a failed publication, **when** the editor reports the failure, **then** the published article and cover remain unchanged and no unreferenced upload remains.
3. **Given** an article with a cover and a pending replacement, **when** the author deletes the article, **then** neither image remains in Storage and the other author's image still works.

### Edge Cases

- A Saved draft for a new article has no public article yet. Its image is private under the same rules as a replacement.
- Selecting a second draft image retires the first private image only when nothing still uses it. Discarding a draft must not delete the live cover.
- A title change can change the slug. The published cover follows the article. An old editor cannot recreate a deleted article by saving a cover.
- A Shared page refreshed before publication still shows the old cover. After publication it must not serve a stale reference. Check both accounts and a signed-out visitor before and after refresh.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The editor MUST let the author add, replace, retain or explicitly remove one optional cover on new and existing articles. An omitted change MUST preserve the current choice.
- **FR-002**: A Saved draft MUST restore the author's pending choice separately from the published cover. Until publication, public Pages and article data MUST expose only the published choice.
- **FR-003**: The server MUST restrict draft images and cover changes to the article's author, including direct requests. Shared content MUST exclude private references and image data.
- **FR-004**: Publication MUST make the selected cover or removal visible on the next fresh article visit, including after a slug change. Articles without covers MUST remain readable, editable and publishable.
- **FR-005**: Conduit MUST reject invalid Uploads with a cover error and preserve the published article on any failed change. An unsuccessful attempt MUST leave no files outside a valid draft or publication.
- **FR-006**: After replacement, removal, draft discard or article deletion, Conduit MUST remove retired files and their Image sizes from Storage and stop serving them. It MUST retain every image still in use.
- **FR-007**: The same publication, privacy, cleanup and no-cover behavior MUST hold on SQLite and Postgres, with no external service required for the default setup.

### Key Entities

- **Article cover**: The optional published image associated with an article, independent of its title or slug.
- **Saved draft**: The author's private choice to keep, replace or remove a cover for one editor target.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In both supported configurations, all four changes (add, keep, replace, remove) give readers the intended result on the first fresh visit after publication.
- **SC-002**: In each configuration, new and pre-existing text-only articles pass all three checks: read, edit and publish without an image.
- **SC-003**: For a new draft, replacement and removal, zero unpublished choices leak to either unauthorized audience before or after a refresh. Zero unauthorized changes succeed.
- **SC-004**: Each replacement, removal, discard and deletion leaves zero unused images or sizes. Both invalid upload and failed publication preserve the live cover. No case removes another article's image.

## Assumptions

- Repeat every independent test on both databases. Use the existing local Storage by default and the Upload checks from 6.2. Use a valid small PNG and text disguised as an image for comparison.
- Cleanup concerns files served by Conduit, not copies readers already downloaded. Responsive delivery and additional formats belong to Roadmap 7.1.
