# Research: Why an old article returned

[036](../036-evaluate-tanstack-db/decision.md#what-prevented-the-stale-write) held a successful read across an editor save. A delayed lookup could restore the previous title. On rename, a delayed list alone could restore the old slug before the lookup finished. A current Settings row was not proof that the Identity Map was current.

## 1. Compare slot state, not the record value

**Decision**: Use the stable slot atom as the in-flight key and its state object as the version in `packages/model/src/adapter.ts`.

**Rationale**: `registry.ts` keeps one atom per Store, type and id. `record.ts` replaces the state even when eviction leaves an empty slot empty. A replacement request can start while the first is pending. Cleanup removes only its own entry.

**Alternatives considered**: Sharing by type and id alone joins obsolete work. Comparing only the value misses empty-to-empty eviction. A second counter duplicates the state change.

## 2. Check success after decoding

**Decision**: Compare both state identity and decoded id immediately before ingestion. Complete all waiters with the same exit.

**Rationale**: The decoded id determines identity. Failure before this check must still report the adapter or Schema error. Store disposal retains its existing scope.

**Alternatives considered**: Repair after ingestion permits a stale notification. Cancelling all work at eviction could mask a typed failure.

## 3. Retire individual slugs in Conduit

**Decision**: Use one write tick for the returned and previous slug. Stamp and evict the previous slug only on change. Apply the same retirement to each confirmed deletion.

**Rationale**: Model cannot know when a caller started a list. Conduit already compares load start with each slug's last acknowledgement. Eviction alone leaves the list path open. A stamp alone cannot stop a find.

**Alternatives considered**: Rejecting the entire list loses unrelated articles. A permanent ban prevents valid reuse. A page-local guard ends on navigation. The experimental service wrapper in 036 is not the production solution.
