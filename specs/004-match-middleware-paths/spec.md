# Feature Specification: Match Middleware to guarded paths

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Draft
**Input**: Roadmap 5.4 (2.4). Restrict the Conduit login check to guarded paths without weakening access control.
**Dependencies**: None.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Protect Settings on every visit (Priority: P1)

As an account holder, I want only the signed-in owner to see personal settings and My articles.

**Why this priority**: A direct address must be as safe as a link inside Conduit.

**Independent Test**: Repeat the existing Settings visits by direct request and browser navigation while signed out and as two different account holders.

**Acceptance Scenarios**:

1. **Given** no Session, **when** a visitor requests `/settings` directly, **then** the login check runs before private content is sent and the visitor goes to `/login`.
2. **Given** a visitor whose Session expired, **when** they follow Settings inside Conduit, **then** they reach login without seeing account data even though browser navigation does not run Middleware.
3. **Given** two accounts with different articles, **when** each opens Settings by either route, **then** each sees only their own settings and articles.

### User Story 2 - Read public articles without a login check (Priority: P2)

As a reader, I want public articles to open without a guarded-page check, including in German.

**Why this priority**: Public reading does not require permission to enter Settings.

**Independent Test**: Observe login-check invocations while requesting a published article and a guarded editor address in English and German.

**Acceptance Scenarios**:

1. **Given** a public article named `sample`, **when** a reader requests `/article/sample` or `/de/article/sample`, **then** the article opens in the requested language with no guarded-page login check.
2. **Given** a signed-out visitor, **when** they request `/editor/sample` or `/de/editor/sample`, **then** the check runs once and sends them to `/login` or `/de/login` respectively.

### Edge Cases

- `/settings?from=feed` stays guarded. `/settings-old` and `/article/settings` do not match Settings.
- A rewrite to Settings must not bypass protection. A rule that ends a request with a redirect does not run the destination's check until that destination is requested.
- The German preference redirect on a direct Home visit and German language information on public responses still apply.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: A maintainer MUST be able to limit Middleware to specified paths, including paths with variable segments. Without a restriction, existing all-path behavior MUST continue.
- **FR-002**: Path matching MUST use the complete routed path after rewrites, respect language prefixes, ignore the query and run a matching check at most once even for overlapping matches.
- **FR-003**: Conduit MUST apply the login check to Settings, Your Feed, Notifications and both new and existing article editors. Signed-out requests MUST go to the corresponding login page before private content is sent.
- **FR-004**: Browser navigation MUST retain its independent access check. The server MUST deny unauthorized private data requests regardless of navigation mode and keep Session pages private and unshared.
- **FR-005**: Public requests MUST skip the guarded-page check without disabling language selection or language information.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: All six Settings visits (signed out and two accounts, each by two modes) reach the correct destination with zero disclosures of another person's data.
- **SC-002**: Across the five guarded destinations in both languages, all ten signed-out direct visits run one login check and reach the correct login page. Both public article visits run zero such checks.
- **SC-003**: The Settings query and rewritten Settings request each trigger one check, even with overlapping path rules. Neither near match triggers a check. A direct Home visit with a German preference goes to `/de`, and `/de/article/sample` still reports German.

## Assumptions

- The existing guarded pages and language choices define the scope. A public page may still identify its reader for personalization. That is not the guarded-page login check.
- No new account permissions, sign-in flow or request conditions are required.
