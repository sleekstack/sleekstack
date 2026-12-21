# Feature Specification: Article authors and tags with Drizzle

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Approved 2026-12-15 after the positive 032 trial and explicit adoption approval
**Input**: [Roadmap 10.3](../../ROADMAP.md#phase-10-server-orm-and-client-collections). Read a Conduit article page with its authors and tags without adding work for each article.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See the right author and tags (Priority: P1)

As a reader, I want each feed entry to show the correct author and only the tags for that article.

**Why this priority**: Articles may share an author or a tag without sharing the rest of their details.

**Independent Test**: List three articles. The first two share an author, the second has no tags and the third shares one of the first article's tags.

**Acceptance Scenarios**:

1. **Given** this feed, **when** the reader opens it, **then** all three articles appear once, the first two show the same author and the second has no tags.
2. **Given** an article with several tags at a page boundary, **when** the reader opens both pages, **then** that article has its full tag list on one page and does not displace another entry.

### User Story 2 - Keep larger pages predictable (Priority: P1)

As a Conduit operator, I want larger pages to avoid an extra lookup for each author or article.

**Why this priority**: Reading more articles should not multiply the number of separate requests for related data.

**Independent Test**: Compare fresh reads of nonempty pages of 1, 10 and 50 articles. Repeat with shared and distinct authors and varied tag counts.

**Acceptance Scenarios**:

1. **Given** each page size, **when** the complete page is read, **then** the number of queries for articles, authors and tags stays fixed within each database.
2. **Given** the returned page, **when** all authors and tags are displayed, **then** no additional lookup is needed.

### Edge Cases

- An empty selection returns an empty page without unrelated authors or tags.
- A page of entirely untagged articles retains all entries and their order.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each returned article MUST include its author and complete set of distinct tags, including an empty set where appropriate.
- **FR-002**: Loading these relations MUST preserve article order, page membership and the total matching article count.
- **FR-003**: The number of queries for a complete nonempty page MUST be constant for a given database, regardless of page size, author reuse or tag count.
- **FR-004**: The comparison MUST record the count and accuracy for each case on SQLite and Postgres separately.

### Key Entities

- **Article**: One entry in the ordered result, with one author and zero or more tags.
- **Author and tag**: Related records that can appear on multiple articles without combining their contents.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every expected article appears once across the tested pages. All author and tag sets match the source articles, including the untagged cases.
- **SC-002**: Across three nonempty page sizes and both author distributions, the difference between the highest and lowest number of reads is zero in each supported environment.
- **SC-003**: Readers can see every listed author and tag without any follow-up retrieval after receiving the page.

## Assumptions

- Requires 10.1 approval, not completion of 10.2. The evaluation covers Drizzle relations for Conduit article lists only.
- Compare equivalent fresh requests. Count the complete article list operation, not unrelated page activity. An empty result may use fewer reads.
