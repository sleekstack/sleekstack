# Feature Specification: Social login for Conduit

**Feature Branch**: `effect-4` (existing branch)
**Created**: 2026-12-13
**Status**: Conditional draft (blocked)
**Input**: Roadmap 9.1. Let a reader sign in without losing access to an existing account.
**Start condition**: Choose an OAuth or OpenID Connect provider and an account-linking policy. Neither decision is made here.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Return to the right account (Priority: P1)

As a reader, I want to open my own Conduit inbox after sign-in.

**Why this priority**: A successful sign-in must identify the right reader.

**Independent Test**: Use a test identity already linked to account A. Give A and B different Notifications.

**Acceptance Scenarios**:

1. **Given** a signed-out reader, **when** the reader completes sign-in with the linked identity, **then** Conduit opens a Session for A and shows only A’s inbox.
2. **Given** a completed sign-in followed by logout, **when** the reader repeats the same callback, **then** Conduit rejects it and Settings still requires sign-in.

### User Story 2 - Stop sign-in safely (Priority: P1)

As a password user, I want to cancel or recover without changing my account.

**Why this priority**: An abandoned attempt must not grant access or lock anyone out.

**Independent Test**: Start with a password account B and a distinct unlinked identity with the same email.

**Acceptance Scenarios**:

1. **Given** an attempt in progress, **when** the reader cancels, **then** the reader stays signed out and can sign in with B’s password.
2. **Given** a matching email but no link, **when** the external identity returns, **then** Conduit neither links nor signs into B and B’s password still works.

### Edge Cases

- Reject an expired return or one from a different browser. Leave any current Session unchanged.
- If two returns arrive together for one attempt, accept at most one. A cancelled attempt cannot be resumed.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Conduit MUST offer social sign-in only when configured and retain password login with or without it.
- **FR-002**: A valid return for an already linked identity MUST establish the usual Session for the linked account alone.
- **FR-003**: Conduit MUST bind each return to one live attempt in the initiating browser and reject expired, cancelled, mismatched and repeated returns.
- **FR-004**: Cancellation or refusal MUST end the attempt without changing links or Sessions and allow a fresh attempt.
- **FR-005**: Matching email alone MUST NOT grant access or link accounts. Enforce the eventual linking policy on the server.

### Key Entities

- Identity link: the association between an external identity and one Conduit account.
- Sign-in attempt: one browser’s pending choice to sign in, which ends on completion, cancellation or expiry.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: For two linked readers with distinct inboxes, both reach their own inbox and see zero entries from the other account.
- **SC-002**: Across cancellation, expiry, wrong browser, replay and email collision, zero attempts grant access to the existing account. Two simultaneous valid returns yield at most one success.
- **SC-003**: Password login succeeds in all three cases: social login off, after cancellation and after a refused link.

## Assumptions

- Linked identities are test preconditions. New account creation, proof for linking and handling of unlinked identities require the policy decision before planning.
- Keep the existing Session protections. Signed-in pages remain private and never enter Shared pages.
