# Feature Specification: Run built Conduit on a requested host

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Conditional draft (blocked)
**Input**: Roadmap 9.7. Let an operator assess a deployment outside the current Node and Docker options.
**Start condition**: A deployment target beyond Node and Docker is requested. No host is selected.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Serve a working Conduit build (Priority: P1)

As an operator, I want to verify that readers can use the built app on the requested host.

**Why this priority**: A working home page alone does not verify a deployment.

**Independent Test**: On the actual target, open the built Global Feed with delayed articles. Check its linked assets, then sign in and change an avatar in Settings.

**Acceptance Scenarios**:

1. **Given** a delayed feed, **when** the visitor opens Home, **then** the styled layout and Loading page arrive before the articles and the completed feed works without reload.
2. **Given** a member signs in and uploads an avatar, **when** the member reloads Settings and then signs out, **then** the Session cookie preserves access until logout and the new picture appears on the public profile. Settings then requires login.

### User Story 2 - Determine operating limits (Priority: P1)

As an operator, I want to know when to stop serving traffic and whether queued work can run.

**Why this priority**: A responsive site can still leave Jobs unprocessed.

**Independent Test**: On the target, fail and restore a Health check. Queue one welcome Mail for a test account and observe Worker behavior.

**Acceptance Scenarios**:

1. **Given** a healthy deployment, **when** a required check fails and recovers, **then** the health response changes from success to unavailable and back to success.
2. **Given** one pending welcome Job, **when** the operator follows the host instructions, **then** a supported Worker delivers one test Mail or the documentation identifies the unsupported mode and the outstanding need for a Worker.

### Edge Cases

- A missing asset must return a missing-file result rather than the Home page. A rejected oversized Upload must leave the previous avatar intact.
- A timed-out Health check must report unavailable. If the host buffers the entire feed, record streaming as unsupported rather than passing the check.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Operators MUST be able to run the production build on the requested host without a development server. Node and Docker MUST remain available unchanged.
- **FR-002**: The host MUST serve the linked styles and browser files and preserve streamed delivery of the layout before delayed content.
- **FR-003**: Conduit MUST preserve Session cookies across requests, deny Settings after logout and keep signed-in pages private and out of Shared pages.
- **FR-004**: Avatar Uploads MUST persist across requests and enforce the existing size and ownership rules.
- **FR-005**: Health checks MUST distinguish healthy operation from failure or timeout and report recovery.
- **FR-006**: Operators MUST test Worker support on the target and document setup, verified behavior, unsupported modes and limits for each check. An untested capability MUST NOT be claimed as supported.

### Key Entities

- Deployment: the built Conduit app running on the requested target with its runtime limits.
- Support record: the tested result and any limitation for each host capability.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the requested host, all linked styles and browser files load. In two delayed feed visits the layout arrives before the articles both times.
- **SC-002**: One sign-in survives a reload, one valid avatar persists and two invalid changes (oversized and wrong owner) leave it intact. Zero private Settings pages are accessible after logout.
- **SC-003**: All four health observations match the induced state: healthy, failed, timed out and recovered.
- **SC-004**: The operator can find results for all six areas (assets, streaming, cookies, uploads, health and Worker). Every claimed Worker mode delivers one test Mail per registration. Zero untested modes are listed as supported.

## Assumptions

- Use the actual requested host, not a local simulation. Until a request exists, keep current deployment instructions and defaults.
- A separate Worker assessment depends on 8.6 if needed. Listing a limitation does not turn a failed requirement into a pass. Other hosts are outside scope.
