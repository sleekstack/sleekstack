# Feature Specification: Localized prerendering

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 8.2. Prepare English and German Conduit feeds before the first visit.
**Dependencies**: 7.4 (German pages and language choice). Extends 2.12 and 2.7.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Read a prepared feed in the chosen language (Priority: P1)

As a reader, I want a shared tag link to open in the language of that link.

**Why this priority**: A copy in the wrong language can affect every later visitor.

**Independent Test**: Prerender /, /de, /tag/travel and /de/tag/travel. Open them with matching language choices, then alternate English and German visits.

**Acceptance Scenarios**:

1. **Given** four prepared pages, **when** a signed-out reader opens each for the first time, **then** each uses its prepared copy with the correct language, document lang, title, description, canonical and Open Graph URLs.
2. **Given** a reader prefers English, **when** the reader opens the German tag link then returns to English, **then** German appears first and the English copy remains English.

### User Story 2 - See a new article in both languages (Priority: P1)

As an author, I want readers in either language to find my new article.

**Why this priority**: Publishing changes Home and the affected tags together.

**Independent Test**: Prepare both languages, pause an older German tag render, publish Lake with tag travel and finish the old render last.

**Acceptance Scenarios**:

1. **Given** Lake was absent from all four copies, **when** publication completes, **then** the next visit to each path shows Lake in the correct language.
2. **Given** an older render finishes after invalidation, **when** another reader opens the German tag, **then** Lake is still present.

### User Story 3 - Keep each reader’s feed private (Priority: P1)

As a Conduit reader, I want my account and favorites to stay private when other people open the same page.

**Why this priority**: A public copy can reach every visitor.

**Independent Test**: Put River on / and /tag/travel. Only Ada favorites River. Open both paths as Ada, Ben and a signed-out visitor before and after anonymous revalidation. Repeat in reverse order and for each language in scope.

**Acceptance Scenarios**:

1. **Given** Ada and Ben have distinct Sessions, **when** each opens both live pages, **then** the header and encoded viewer identify only that reader, River is favorited only for Ada, and both responses are private, no-store without reading or changing the Shared page cache.
2. **Given** a signed-out visit follows each account, **when** the visitor opens both pages before and after revalidation, **then** the header offers sign-in, viewer is absent or null, favorited is false and neither the HTML nor encoded Loader data contains private account or Session values.

### Edge Cases

- A selected tag with no articles shows the empty feed in the requested language.
- If German preparation fails, report that path. Never substitute an English copy or discard a valid English result.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Conduit MUST prerender Home and each selected tag in English and German without a Session, with a separate reusable cache entry per path and language. Only a complete public success (status 200, no cookie set) qualifies.
- **FR-002**: Each copy MUST match its live localized page in text, lang and Metadata, including title, description, canonical and Open Graph addresses. Saved preferences MUST NOT alter a shared copy.
- **FR-003**: Publishing MUST invalidate Home and all affected tags in both languages immediately. Neither stale copies nor late older renders may serve later visits.
- **FR-004**: Preparation MUST distinguish empty feeds from failed paths and identify failures by localized path.
- **FR-005**: A request with a Session MUST bypass Shared page cache reads and writes and receive Cache-Control: private, no-store. Its header, viewer and favorited flags MUST match the current reader.
- **FR-006**: Revalidation MUST run without a Session. Shared HTML and encoded Loader data MUST match the signed-out visitor and exclude private data.

### Key Entities

- Localized copy: one public feed and its matching Loader data and Metadata for a resolved language and path.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All four first visits use prepared copies. All four match their live language and Metadata after reversing the visit order.
- **SC-002**: Lake appears on 4 of 4 first visits after publication and remains visible after the delayed render. Zero failed paths appear as successful copies.
- **SC-003**: All 12 live visits per language (2 paths × 3 visitors × 2 stages) show the expected header, viewer and favorite state in each visit order. Zero private values appear in public copies.

## Assumptions

- The checks use one selected popular tag and the existing language choice rules. Resolve entry preferences before comparing copies.
- Article text stays as written. Locale domains and static export are separate items.
