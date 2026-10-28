---
satisfies: [R9]
---
# fn-72-realworld-on-record-types.7 realworld: README for the records

Touches: [apps/realworld/README.md]

## Description
Document the records, where adapters live, what is deliberately not records, and what task 1 found about the Store.

**Size:** S
**Files:** `apps/realworld/README.md`

### Approach
- Fold task 1's `## Findings` note into the README's architecture section; keep it factual and short.
- State: login and register are actions that push an Account; lists use loaders; writes are service calls, because `commit` needs the id to stay; the Conduit wire is why `records(...)` is not used here (link ADR 0057).

### Investigation targets
**Required**:
- `apps/realworld/README.md` - existing structure

### Acceptance
- [ ] The README names the four records, the adapters' location and the exclusions above
- [ ] `prettier --check apps/realworld/README.md` passes

## Acceptance
- [ ] TBD

## Done summary
TBD

## Evidence
- Commits:
- Tests:
- PRs:
