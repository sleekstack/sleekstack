# Feature Specification: Static export of public Conduit pages

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 8.5. Publish selected public pages as a snapshot that needs no running Conduit server.
**Dependencies**: 8.2 (localized prerendering). Extends 2.7 and 2.15.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Read the snapshot on a file host (Priority: P1)

As a publisher, I want to host selected English and German feeds as files.

**Why this priority**: Readers must be able to open a shared address without the live app.

**Independent Test**: Export /, /de, /tag/travel and /de/tag/travel. Stop Conduit and serve only the exported files without Node. Open each address directly and follow included links.

**Acceptance Scenarios**:

1. **Given** the live app is offline, **when** a reader opens each selected page, **then** the feed, styles, local images, language and Metadata match the public original and all required local assets load.
2. **Given** Ada and Ben have different favorites, **when** both accounts and a signed-out visitor open the snapshot before and after a fresh export following revalidation, **then** all see signed-out content; no exported file includes private viewer values, favorites tied to an account or Session data.

### User Story 2 - Know what needs a live site (Priority: P1)

As an operator, I want to know which paths were omitted and which actions still need Conduit.

**Why this priority**: A successful export report must not conceal missing pages.

**Independent Test**: Select Home, /settings and an unprepared article path. Compare the report and published files with the instructions for readers.

**Acceptance Scenarios**:

1. **Given** a mixed selection, **when** the operator exports it, **then** the report names each unsupported path and reason, neither has a file and Home is identified as supported.
2. **Given** a reader follows an unexported article link or wants to sign in, favorite or publish, **when** the operator consults the export guide, **then** it distinguishes included links from each operation that requires the live site.
3. **Given** a travel snapshot is being prepared, **when** Lake is published and invalidates the source before export completes, **then** the export either includes Lake or reports the affected paths as incomplete, never presenting the old render as current.

### User Story 3 - Keep each reader’s feed private (Priority: P1)

As a Conduit reader, I want my account and favorites to stay private when other people open the same page.

**Why this priority**: A public copy can reach every visitor.

**Independent Test**: Put River on / and /tag/travel. Only Ada favorites River. Open both paths as Ada, Ben and a signed-out visitor before and after anonymous revalidation. Repeat in reverse order and for each language in scope.

**Acceptance Scenarios**:

1. **Given** Ada and Ben have distinct Sessions, **when** each opens both live pages, **then** the header and encoded viewer identify only that reader, River is favorited only for Ada, and both responses are private, no-store without reading or changing the Shared page cache.
2. **Given** a signed-out visit follows each account, **when** the visitor opens both pages before and after revalidation, **then** the header offers sign-in, viewer is absent or null, favorited is false and neither the HTML nor encoded Loader data contains private account or Session values.

### Edge Cases

- Report a missing required asset against the affected page. Do not mark the page complete.
- An explicit invalidation cannot change files already distributed. A new export must not reuse the invalidated copy.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Operators MUST be able to export only selected public prerendered paths with required assets, matching public Loader data, language and Metadata for direct reading without a running app.
- **FR-002**: Export MUST exclude Session and private data from every file, regardless of who initiated it. Static visits MUST always show the signed-out view.
- **FR-003**: The report MUST distinguish complete paths from unsupported dynamic, guarded, unprepared or incomplete paths and state the reason for each omission. Unsupported paths MUST produce no page files.
- **FR-004**: The export guide MUST identify included links and explain which destinations and actions still need a live server, including account access, favorites and publishing.
- **FR-005**: Explicit invalidation MUST take priority over stale or in-progress source copies. Export MUST regenerate affected pages or report them incomplete before release.
- **FR-006**: A request with a Session MUST bypass Shared page cache reads and writes and receive Cache-Control: private, no-store. Its header, viewer and favorited flags MUST match the current reader.
- **FR-007**: Revalidation MUST run without a Session. Shared HTML and encoded Loader data MUST match the signed-out visitor and exclude private data.

### Key Entities

- Snapshot: the fixed set of public pages and assets released together. The export report records the outcome for each selection.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All four direct visits work with the app stopped, with zero missing required local assets and all four sets of Metadata intact.
- **SC-002**: Across 24 snapshot visits (4 paths × 3 visitors × 2 exports), every view is anonymous. Inspection of all files finds zero private values.
- **SC-003**: Both unsupported selections have reasons and zero page files. An operator can identify all four live-site needs in Story 2 using the guide alone.
- **SC-004**: Zero invalidated or incomplete pages are reported as current during the publication and missing-asset checks.
- **SC-005**: All 12 live visits per language (2 paths × 3 visitors × 2 stages) show the expected header, viewer and favorite state in each visit order. Zero private values appear in public copies.

## Assumptions

- Live privacy checks apply to the source site. Static files cannot personalize a visit or update themselves. Publishing a new snapshot replaces the previous release.
- Only selected public pages are in scope. Export does not provide offline account actions or copy remote sites.
