# Feature Specification: Record consistency after a write

**Feature Branch**: `develop` (existing branch, feature 037)
**Created**: 2026-12-15
**Status**: Implemented, retrospective
**Input**: Keep earlier reads from undoing accepted writes in Model and Conduit.

## User Scenarios & Testing

### User Story 1 - Keep the saved record (Priority: P1)

An author saves a correction while two readers wait for the previous title. Neither reader should receive the old title as a successful result.

**Why this priority**: A delayed answer could undo a confirmed save even when the page still showed the right title.

**Independent Test**: Hold a lookup, save, start another lookup and release the two answers in either order.

**Acceptance Scenarios**:

1. **Given** two readers waiting for the same record, **When** a save takes effect before the old answer arrives, **Then** both reads stop without publishing the old value, even briefly.
2. **Given** a lookup in progress, **When** the record is removed, even if already absent, **Then** a new lookup can start immediately and the first cannot replace or disrupt it.
3. **Given** a lookup for one record, **When** the answer identifies another, **Then** neither record changes and the lookup does not succeed.

### User Story 2 - Keep the new article address (Priority: P1)

A Conduit author changes a title. Readers should find the saved article under its current slug, the part of its address that identifies it.

**Why this priority**: An earlier list could restore the old slug independently of a single lookup.

**Independent Test**: Start a list and individual lookups before an edit. Deliver them after the save. Repeat with a prefetched page opened after a rename.

**Acceptance Scenarios**:

1. **Given** an unchanged slug, **When** earlier reads finish, **Then** the saved title remains.
2. **Given** a rename, **When** earlier results contain both slugs, **Then** the old slug stays absent and the new one keeps the saved title. Other articles still load.

### User Story 3 - Keep only confirmed deletions (Priority: P1)

An author deletes an article from its page or selects several in Settings. A refusal must not remove the article.

**Why this priority**: A late response could restore a deleted record. Treating the entire selection as deleted would also hide refused records.

**Independent Test**: Accept one Settings deletion, refuse another and deliver an earlier page result.

**Acceptance Scenarios**:

1. **Given** a successful deletion, **When** an earlier list or lookup finishes, **Then** the record stays absent.
2. **Given** mixed results, **When** Settings reports the refusal, **Then** only the accepted record is absent and the refused row remains selected.

### Edge Cases

- A failure after removal still reports the original missing record or invalid data.
- Another reader in a separate Store can finish independently. Closing a Store ends its pending reads.
- A load started after a write may legitimately reuse the old slug.

## Requirements

### Functional Requirements

- **FR-001**: Readers MUST share a pending lookup only for the same Store, Record Type, id and unchanged record state.
- **FR-002**: A successful answer overtaken by a write or removal, or for a different id, MUST interrupt all its waiters without a write or stale notification.
- **FR-003**: A replacement lookup MUST remain shareable after the older lookup finishes. Failures MUST retain their original kind and MUST NOT be reused. Closing the Store MUST stop pending work.
- **FR-004**: Conduit MUST protect the saved slug and, on rename, retire the previous slug against earlier lookups, lists and prefetched pages.
- **FR-005**: Article and Settings deletions MUST retire only confirmed successes. Settings MUST keep refusals selected and show the error.
- **FR-006**: Unaffected records and later loads MUST remain eligible, including reuse of a retired slug.

### Key Entities

- **Identity Map**: The records shared by views in one Store. Record Type and id identify a record within it.
- **Article**: A Conduit record identified by its slug. A rename changes its identity.
- **Acknowledged write**: A successful save or deletion applied to the shared records. Its order relative to the start of a read determines which result can apply.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Two waiting readers receive zero stale successes and observers receive zero stale updates. A wrong-id answer changes zero records.
- **SC-002**: In both completion orders the replacement survives. The separate Store, missing record and invalid data cases each retain their own outcome.
- **SC-003**: After each delayed response, an edit or rename leaves exactly one saved record across the affected slugs. A confirmed deletion leaves zero. Unrelated and later reads succeed.
- **SC-004**: For one accepted and one refused Settings deletion, only the refused record remains, with the refusal visible and the row selected.

## Assumptions

The guarantee covers shared records in a live Store after the application applies a write. It does not order server writes, rewrite list membership, or promise that a later server response is current. No change to storage, permissions or the choice of data library is part of this fix.
