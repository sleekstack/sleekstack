# Feature Specification: Author-only Saved draft preview

**Feature Branch**: `develop` (existing branch)
**Created**: 2026-12-13
**Status**: Approved by author preview request, 2026-12-15. Static export prerequisite 022 completed.
**Input**: Roadmap 9.5. Let authors read unpublished text as an article without changing what readers see.
**Start condition**: Authors need a preview of unpublished content. The existence of autosave does not establish that need.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Preview the last save (Priority: P1)

As a Conduit author, I want to check my article before I publish it.

**Why this priority**: Preview must not publish work by mistake.

**Independent Test**: Save a new article with a distinct title and body. Separately save edits to an existing article with a different public title.

**Acceptance Scenarios**:

1. **Given** a new Saved draft, **when** the author previews it and returns to the editor, **then** the preview shows the saved title and body and the editor still has the draft. No article appears in the feed.
2. **Given** an existing article and a saved revision, **when** the author previews the revision and opens the public address, **then** only the preview shows the revision and the public address still shows the published text.

### User Story 2 - Keep unpublished text private (Priority: P1)

As an author, I want only my account to see my Saved draft even if someone copies the preview address.

**Why this priority**: A public copy cannot be recalled by closing the editor.

**Independent Test**: Give A and B different drafts. Compare both accounts and a signed-out visitor before and after revalidation of Home and a tag page. Inspect an export of those pages.

**Acceptance Scenarios**:

1. **Given** A has previewed a draft, **when** B and the visitor request A’s preview and its data directly, **then** neither receives A’s content or private Metadata.
2. **Given** a unique phrase in each draft, **when** the three viewers read Home and the tag before and after revalidation, **then** neither phrase appears in any feed, shared copy or public export.

### Edge Cases

- If a save is pending, show only the last successful save. If none exists, report that there is no saved version to preview.
- After publication drops the Saved draft, reopening its preview must not return old text. A signed-out author loses access on the next request.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Preview MUST read only the current author’s Saved draft for the selected editor target and distinguish it from the public article.
- **FR-002**: Opening or closing preview MUST NOT publish, change or remove a draft or article. Only Publish Article may publish and drop the draft.
- **FR-003**: The server MUST enforce author access on every preview and data request. Missing or removed drafts MUST yield no preview content.
- **FR-004**: Requests with a Session MUST bypass Shared page reads and writes and receive private, no-store page responses. Revalidation MUST run without a Session.
- **FR-005**: Public articles, Shared pages, public Metadata, encoded Loader data for public pages and static exports MUST exclude unpublished content. Preview itself MUST NOT be exported.

### Key Entities

- Saved draft: the last successful save for one author and one target, either a new article or an existing article slug.
- Preview: a private reading view of that save, separate from the published article.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For both a new article and a revision, preview matches the saved title and body. Returning to the editor leaves both saves intact and changes zero public articles.
- **SC-002**: Across two accounts and a visitor, only the owner can read each preview. Direct page and data requests disclose zero draft fields to anyone else.
- **SC-003**: Before and after revalidation, both public pages and their exported copies contain zero draft phrases in text, page data or Metadata. No preview address appears in the export.
- **SC-004**: After publication or logout, zero repeat requests return the old private preview.

## Assumptions

- Use existing editor targets and publication rules. Unsaved local edits, public preview links and joint editing are outside scope.
- Static export verification depends on 8.5. A missing export is not proof of isolation.
