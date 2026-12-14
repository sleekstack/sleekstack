# My articles comparison contract

Use the existing settings Page, `MyArticles({ loaded })` and service contracts. No public collection API. Only the trial variant may use a collection. Feed and detail stay independent observers.

## Inputs and ownership (FR-001)

Give both variants identical seeded data, viewer, Loader responses and scripted service outcomes in separate fresh runs. Resolve Query through `QueryClientTag`. Seed membership from the full Loader result, ingest records via `enter`, and exercise `ArticleRecord.find` through `ArticleAdapter` on a missing id. Check typed read failure and disposal. Send edits and deletes only through `ArticlesApi`. Instrument client identity, live emissions, adapter calls, service calls and cleanup. No server subscription or duplicate hydration request.

## Observable checks

| Case | Required observations |
| --- | --- |
| Query isolation (FR-001, FR-004) | The trial uses an all-pages key under `articles` distinct from feed page keys and from other viewers and list scopes. Updating one entry must not replace another list's membership or order. |
| Edit (FR-002) | Save through the editor. Revisit table, feed and detail without reload. Exactly one current title per applicable view, correct link, no old slug or stale title after late responses. Test unchanged and changed slugs. While mounted, only a selected row transfers its selection to the new slug. Unrelated selections stay intact. A late response must not restore the old selection. |
| Table (FR-002) | Compare all three sorts, title filtering, select visible and clear. While mounted, deliver an accepted edit that moves a row and one that removes a match. Clear the filter to see one updated row. Verify empty list versus no match. |
| Mixed result (FR-003) | Delay two deletes. Record baseline timing separately. In the trial observe both pending removals before resolving. Accept X and refuse Y through a typed service failure. Repeat in reverse settlement order. Only Y returns, selected once, with an identifiable error. Change sort and filter during the wait. Hidden Y returns once on clear. |
| Persistence (FR-003) | Before retry, verify X absent in table and feed and unavailable by detail read, Y present everywhere. Retry only Y and check successful removal and error clearance. |
| Isolation (FR-004) | Switch A to B while A has selected rows, a refusal and a delayed request. Complete it as B, sign out, then return as A. No foreign rows in settings, selection, errors or late writes. Verify server refusal independently of navigation. |

## Decision (FR-005)

One future `specs/036-evaluate-tanstack-db/decision.md` must pair expected and actual outcomes for both variants with test references, versions and blockers. Trace identity, reads, edits, rollback and disposal to owners. List work removed, retained and added with before/after paths. Count a removal only if no equivalent work moved elsewhere. Recommend adoption only if at least one recurring responsibility disappears, all required trial checks pass, no baseline behavior regresses and one Identity Map remains. Otherwise retain phase 3 and name the reason, including missing evidence. No rollout follows automatically.
