# Feature Specification: Runtime Public variables

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 8.1. Use one Conduit build at different public origins without exposing server settings.
**Dependencies**: None. Extends 2.13.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Follow links to the right site (Priority: P1)

As a Conduit reader, I want links in Mail and shared articles to return me to the site I visited.

**Why this priority**: A wrong origin sends readers and private Mail links to another deployment.

**Independent Test**: Start the same build at https://east.example and https://west.example with the public origin selected at runtime. Request password reset Mail and open River directly and from Home on each site.

**Acceptance Scenarios**:

1. **Given** both sites are running, **when** each reader requests Mail, **then** each reset link starts with the requesting site origin.
2. **Given** River appears on both sites, **when** a reader opens it directly and by browser navigation, **then** the address, canonical URL, Open Graph page URL and Open Graph image URL use that site origin and retain their intended paths.

### User Story 2 - Control what readers can see (Priority: P1)

As an operator, I want to publish only the values I select and keep existing deployments unchanged.

**Why this priority**: A deployment change must not disclose secrets or require every operator to opt in.

**Independent Test**: Build with a known origin. Supply distinct runtime values for the origin, an unselected Public variable and a server secret. Compare default and selected runs.

**Acceptance Scenarios**:

1. **Given** no runtime selection, **when** the operator changes the environment after building, **then** Mail, Metadata and browser links keep the build origin.
2. **Given** only the origin selected, **when** a signed-out reader and two accounts (Ada and Ben) inspect the delivered page and navigation data, **then** only the selected runtime value appears; neither the unselected override nor the secret appears.

### Edge Cases

- Reject a server-only key selected for publication without printing its value.
- Reject a missing or invalid selected origin before sending Mail or serving inconsistent links. An incoming host name cannot override the selection.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Operators MUST be able to select Public variables per deployment without rebuilding. Unselected values MUST retain their build-time behavior by default.
- **FR-002**: Conduit MUST use the same configured public origin for Mail, canonical and Open Graph URLs, direct visits and browser navigation within each deployment.
- **FR-003**: The browser MUST receive only explicitly selected runtime keys and values. Server-only selections MUST fail without revealing their values.
- **FR-004**: An invalid or missing selected origin MUST prevent use of that configuration and identify the affected key without revealing its value.

### Key Entities

- Public variable: a setting suitable for readers. Runtime selection replaces its build value for one deployment only.
- Public origin: the site address including scheme, host and any explicit port.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Both deployments pass all five origin checks (Mail, canonical, Open Graph page and image, browser destination) with one build and zero cross-site links.
- **SC-002**: All three visitors receive zero unselected runtime values or secrets. Both default and opt-in runs use the intended origin.
- **SC-003**: All three invalid configurations (private key, missing origin, malformed origin) stop before publication with no secret in the report.

## Assumptions

- Each deployment has one trusted origin. Changing it during a running visit and selecting languages by domain are outside 8.1.
- Selection controls runtime overrides. It cannot remove public values already included during a build.
