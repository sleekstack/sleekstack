# 036 trial data

| State          | Owner and invariant                                                                                                                                                                                                                                                                             |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Article        | `ArticleRecord` in the viewer's AtomStore. One slot per `article` and slug. The Record Adapter reads by id. Services return accepted changes. `Article.title`, `createdAt` and `favoritesCount` come from the record, never an editable collection copy.                                        |
| Membership     | Settings Loader supplies all pages. `Membership.query key` identifies all pages under `articles`. Include list scope and viewer. Never reuse a feed page key. The collection projects unique slugs and source order only. A missing record needs a guarded read, not a second source of fields. |
| Table          | Component owns current title filter, column and direction, selected slug set and pending actions. Select all affects visible rows only. A hidden selection does not add a visible row.                                                                                                          |
| Delete attempt | Identify by viewer generation, slug and attempt. Track pending, accepted or refused with typed cause. A pending removal changes visibility, not the canonical record. Only the matching attempt can settle.                                                                                     |
| Comparison     | Key by revision, variant, scenario and viewer alias. Capture before, pending and settled rows, URLs, selection, errors, service calls, subscriptions and authoritative reads. Link each removed, retained or added responsibility to code and a test.                                           |

## Transitions

1. Seed once from the Loader. Hydrate with the same order. Subscribe only on the client and dispose on removal.
2. Save acknowledged: push the returned record. If the slug changes, retire old membership and old slot, remap any surviving selection and use only the returned link. Re-evaluate the active filter and sort. Late loads must not revive retired keys.
3. Delete selected: hide each pending slug separately. On acceptance remove membership and selection, invalidate stale lists and prevent stale detail fallback. On refusal restore membership once, keep selection and show a retryable error. Use current Table rules, not a saved row index. Retry clears the prior error on success.
4. On account change detach old observers, discard pending presentation state and clear viewer data through the existing identity lifecycle. Ignore late completions from the old generation, even after switching back. No server schema or persistent client store is added.
