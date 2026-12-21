# Feature Specification: Host and header conditions for request rules

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 5.5 (2.5). Limit Conduit redirects, rewrites and response headers to intended requests.
**Dependencies**: None.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Follow old article links on the intended host (Priority: P1)

As a reader, I want an old article bookmark to lead to the same article without losing its query.

**Why this priority**: A permanent redirect on the wrong host can change future visits.

**Independent Test**: Configure the legacy redirect for `legacy.example` only. Request the same old link there and on `read.example` with no other matching rule.

**Acceptance Scenarios**:

1. **Given** the configured host, **when** a reader opens `/articles/sample?ref=mail&tag=a&tag=b`, **then** a permanent redirect leads to `/article/sample?ref=mail&tag=a&tag=b` on that host.
2. **Given** `read.example`, **when** the reader opens the same link, **then** the legacy rule issues no redirect and ordinary routing handles the original address.

### User Story 2 - Mark only matching responses (Priority: P1)

As a Conduit operator, I want a response to identify a partner request only when its request header matches.

**Why this priority**: An incorrect label makes unrelated visits look like partner traffic.

**Independent Test**: Require the request header `X-Edition: partner` on `/article/sample` for the response header `X-Conduit-Edition: partner`.

**Acceptance Scenarios**:

1. **Given** the matching path, **when** the request includes `x-edition: partner`, **then** the response includes the partner label once.
2. **Given** the same path, **when** the header is absent or has value `public`, **then** the response has no partner label and still shows the article.

### User Story 3 - Route an alias without changing its address (Priority: P2)

As a partner reader, I want my Conduit reading link to keep its address while showing the agreed article.

**Why this priority**: An alias must keep working when a more specific rule precedes a general one.

**Independent Test**: For `/read/sample`, put a rewrite to `/article/sample` requiring both `read.example` and the partner header before an unconditional rewrite to Home.

**Acceptance Scenarios**:

1. **Given** both conditions match, **when** a reader opens `/read/sample?ref=mail`, **then** the article receives `ref=mail`, the address stays unchanged and response header rules use `/read/sample`.
2. **Given** either or both conditions fail, **when** the same path is requested, **then** the reader sees Home at the unchanged address with the query intact.
3. **Given** two eligible redirects for the alias as well as a rewrite, **when** a reader follows the alias, **then** only the first eligible redirect determines the destination.

### Edge Cases

- `legacy.example.other` does not match `legacy.example`. Host and header names ignore case. An exact header value comparison distinguishes `Partner` from `partner`.
- A matching header cannot compensate for a different path. A skipped rule cannot remove headers from an earlier match.
- A rewrite to Settings still requires sign-in. A partner label is not proof of identity.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Each redirect, rewrite and response header rule MUST support an optional host, request header conditions or both. The path and every supplied condition MUST match. Unconditional rules MUST retain their behavior.
- **FR-002**: Matching MUST compare complete hostnames and header names without regard to case, require present headers and compare their values exactly. A failed condition MUST leave later rules eligible.
- **FR-003**: The legacy article redirect MUST apply only on its configured host, preserve the article identifier and query including repeated values, and retain permanent status. Temporary redirects MUST remain temporary.
- **FR-004**: Redirects MUST take precedence over rewrites. Within each group the first eligible destination wins. A rewrite MUST preserve origin, visible address and query and pass the routed path to Middleware.
- **FR-005**: Response headers MUST combine eligible rules in declaration order against the original request path and headers. Later matches replace an earlier value for the same name without dropping unrelated headers.

### Key Entities

- **Request rule**: A path, optional conditions and an outcome: redirect, rewrite or response headers.
- **Requested and routed addresses**: The reader's original address and the destination used to serve a rewrite.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Of three hosts (configured, other and suffix lookalike), exactly one redirects the legacy link. All three query entries remain in order.
- **SC-002**: Only one of four header cases (matching, missing, different value and different value case) adds the label. Two eligible header rules with one conflicting name leave the later value and all unrelated names.
- **SC-003**: Across all four combinations of host and header match, one alias visit shows the article and three show Home. All four preserve the address and query.
- **SC-004**: With a competing rewrite, a matching permanent redirect and a matching temporary redirect each win in separate trials and retain their stated duration. A signed-out rewrite to Settings exposes zero private fields.

## Assumptions

- Hosts, labels and aliases are test examples. Conditions apply to the incoming request, not values added to the response.
- Domain-based language selection, wildcard hosts and new access permissions are outside 5.5.
