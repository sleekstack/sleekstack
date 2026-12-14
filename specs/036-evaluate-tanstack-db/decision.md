# 036: My articles evaluation

**Latest result: [online retry](#online-retry). Retain phase 3.** Installation succeeded. The trial exposed a stale title in My articles after a real editor save. It did not eliminate a recurring maintenance task.

## First run: offline

**Retain phase 3. The collection trial was blocked before mounting.** Neither pinned package resolved offline. This is not a compatibility failure. No paired run established one Identity Map, equivalent behavior or less maintenance. Do not close roadmap 10.5 on this evidence.

## Run and dependency evidence

2026-12-13, `87d8aeab30b7c17bc6d448addd4e7de40eeb32d8` plus existing uncommitted changes. This revision applies to every row below. Disposable copy of source and installed dependencies, without Git metadata, local data or environment files. No symlink resolved outside the copy. SQLite, Postgres URLs unset. Node 22.20.0, pnpm 11.1.3, Vitest 4.1.12, Effect 4.2.1, Query Core 5.104.1, Table Core 9.3.1. Copy lockfile SHA-256 `7daa4a425061ac691a4904745434a29582acf78f3a65436e08470492908e6094`. The workspace lockfile differed at the realtime importer when compared later. No changes were copied back. Spec Kit defaulted to 001; the non-persistent directory override verified 036.

**T001, before pins:** [Quickstart](quickstart.md) first six commands. An initial Turbo invocation rejected combining `--force` and `--cache`. With `--force` alone the build passed 24/24 uncached. Settings 3 passed, 19 excluded by name; records/feed/identity 58, Table 1, model 9, Query 11 passed. Total 82 passed, no failures.

**T002, blocked:** In both `packages/query/package.json` and `apps/realworld/package.json`, the temporary diff under `devDependencies` was:

```diff
+    "@tanstack/db": "1.0.0-rc.1.8",
+    "@tanstack/query-db-collection": "1.5.4",
```

`pnpm install --lockfile-only --offline --ignore-scripts --no-frozen-lockfile --strict-peer-dependencies` failed with `ERR_PNPM_NO_OFFLINE_META` for DB. A separate collection-only attempt gave the same error for the collection (`pnpm --offline view` did not support the option). No candidate lockfile delta. [Declared peers](research.md) are not resolved peers. The existing lock has one Query Core version, not proof of client reuse. Removed both pins. To resume, provision both exact packages, transitive dependencies and metadata offline in a fresh copy. Restart at T001. No registry fallback or mock collection.

## Contract comparison

[Contract](contracts/interface.md) and [state transitions](data-model.md). A and B label authors, not stored identifiers. Baseline observations are independent existing tests, **not** identical-seed paired traces. Trial entries are unrun, never zero events. T004 through T021 lack a working collection harness.

| Scenario / viewer | Required | Baseline observed | Collection trial |
| --- | --- | --- | --- |
| Read / A, B | One scoped client, unique all-pages membership, no server observer or duplicate hydration call | [Settings tests](../../apps/realworld/test/article.test.ts) hydrated separate owners, showed Charlie, Alpha, Bravo without a service call in the sort fixture, and loaded 101 rows ending with Many 1 in another run. [Record tests](../../apps/realworld/test/records.test.ts) exercise slug lookup and typed misses. | Blocked: no key isolation, `enter`, adapter miss, emission, hydration or disposal trace. |
| Edit / A | Current title and URL once in settings, detail and feed for both slug outcomes, even after late reads | Article tests cover editor navigation to a new slug and old slot eviction. Record tests cover stale loads versus acknowledged writes. No joint three-view count or delayed adapter race measured. | Blocked: stale and duplicate counts unknown; selected and unselected remapping untested. |
| Table / A | Reapply all three sorts, filter and visible selection after edits | Title ascending gave Alpha, Bravo, Charlie. Filter `r` gave Bravo, Charlie. Select-all counted 2. No mounted edit under all sorts, empty/no-match comparison or late selection check. | Blocked: no post-emission order or selection. |
| Mixed delete / A | Hide X and Y pending; accept X, refuse Y in either order; restore only selected Y with error under current rules | Settings deselected Charlie, deleted Bravo, showed Charlie and zero selected, then Alpha and Charlie on clear. This was not a refusal. Source updates after partition; pending timing not measured. | Blocked: no two-order, hidden refusal, error or late-attempt evidence. |
| Persistence / A | Before retry, X absent and Y present in table, detail and feed; retry only Y and clear error | No authoritative mixed-result reads or retry in this run. | Blocked: no service or read trace. |
| Isolation / A, B, signed out, A | No selection, errors, observers or late writes cross accounts; enforce server denial | Separate owner mounts are not a live switch. [Service tests](../../apps/realworld/test/articles.test.ts) cover non-author delete returning `Forbidden`. | Blocked: no pending switch, sign-out or return trace. |

## Ownership and maintenance

- **Removed: none demonstrated.** The [settings Table](../../apps/realworld/app/%28guarded%29/settings/_my-articles.tsx) keeps Loader rows in `useLocal`, uses slug IDs and filters successes after `Effect.partition`. The proposed `apps/realworld/test/my-articles-trial.tsx` was not built. There is no measured before/after implementation diff for T025.
- **Retained:** [Loader](../../apps/realworld/modules/shared/loaders.ts) gathers pages of 100. Table owns sort, filter and selection. [Query](../../packages/query/src/client.ts) mounts and clears the scoped client. [Lists](../../apps/realworld/modules/articles/application/lists.ts) key feed pages by path, page and viewer and invalidate `articles` without immediate refetch. [ArticleAdapter](../../apps/realworld/modules/articles/infrastructure/index.ts) reads through the service. [Record ingestion](../../apps/realworld/modules/articles/application/record.ts) orders pushes per Store and slug; [editor](../../apps/realworld/app/%28guarded%29/editor/_editor.tsx) uses `ArticlesApi`, pushes acknowledgments and evicts a changed slug. Settings calls `ArticlesApi.delete`, keeps unsuccessful selections and surfaces the first failure. No optimistic rollback exists there. See settings and record cases above and [adapter tests](../../packages/model/src/__tests__/adapter.test.ts) for shared lookup and interruption.
- **Added if implemented, not observed:** viewer/list-specific all-pages slug and order projection, record-only field reads, retired-slug and late-read guards, selection transfer, independent pending attempts and typed rollback, accepted-delete invalidation and stale detail protection, viewer generation checks and client-only observer disposal. The unrun contract cases above are the tests needed to justify each cost. Moving row reconciliation into membership does not count as removal.

## Independent controls and verification

Temporary test diff, removed after execution. Each disabled guard first failed its test, then passed with the guard enabled:

| Scratch path | Executed control, not candidate evidence |
| --- | --- |
| `apps/realworld/test/architecture.test.ts` | Added production import scan using `importsOf` over root, modules, app and server. Matched both package names and both trial module samples, no production matches. Focused 1 passed, 6 filtered. |
| `packages/query/src/__tests__/collection-trial.test.ts` | Added one test using `QueryClientLive`, `QueryClientTag` and real Query Core observers. Reject a second client by reference; observer counts 1, 2 (duplicate), 1 (leak), 0; cache empty after scope close. |
| `apps/realworld/test/my-articles-trial.test.ts` | Added one synthetic trace validator. Reject missing or duplicate variant and mismatched revision, seed, viewer, scenario, calls or authoritative reads. No app mount in this test. |

The two focused trial commands each passed **one control only**. [Quickstart](quickstart.md) broad Turbo runs used `--force --continue --env-mode=loose` with a restricted environment and private home, zero cached tasks. Results include the controls, not additional paired runs:

- Query/model/Table filters: **11/12 tasks passed**, all type checks passed. Core 29, UI 193, Table 1, model 22 passed. Query 22 passed, 1 failed. In `packages/query/src/__tests__/pack.test.ts:112` the temporary safety diff was `--prefer-offline` to `--offline`. The consumer install lacked `tough-cookie@6.1.1` (`ERR_PNPM_NO_OFFLINE_TARBALL`). This failure is separate from the candidate pins.
- Realworld: 25/25 tasks passed including type check. 278 tests passed, 1 Postgres case skipped by configuration. `pnpm --filter realworld check` passed.
- Cleanup: removed both temporary test files, restored architecture and pack tests and both manifests, verified the copy lock stayed unchanged across the second resolution and checks. Repeated the six baseline commands: 24/24 uncached build, same 82 passes and 19 filtered. Settings Page and component, Query/model/Table/db entry points and five Migration files matched the workspace. No application, public API, storage or visual change delivered.

## Decision controls

Apply each veto independently with all other conditions assumed satisfied: missing variant or observation → retain; another mutable article owner → retain; any behavioral regression → retain; equivalent replacement work → retain. Here the missing paired runs and zero demonstrated removals each suffice. SC-001 and SC-002 are unverified. SC-003 supports only retention. Neither a second owner nor a regression was established. See [TANSTACK.md](../../TANSTACK.md) and [tasks](tasks.md). No rollout.

## Online retry

2026-12-13, `87d8aeab30b7c17bc6d448addd4e7de40eeb32d8` plus the current uncommitted snapshot. This section supersedes the offline blocker, not the original observations. New disposable copy, private home, no copied dependencies, data, environment files or Git metadata. Node 22.20.0, pnpm 11.1.3, Vitest 4.1.12. SQLite only. No Postgres or broker configuration. The checklist remained 16/16.

### Installation and scope

Both registry version endpoints returned HTTP 200. `pnpm install --frozen-lockfile` passed. The forced baseline build passed 24/24. Focused checks passed 97 tests: settings 3 (19 filtered), records/feed/identity 73, Table 1, model 9, Query 11. This snapshot has more tests than the offline run.

`pnpm --filter @sleekstack/query --filter realworld add -D -E --strict-peer-dependencies @tanstack/db@1.0.0-rc.1.8 @tanstack/query-db-collection@1.5.4` succeeded under the existing workspace policies. Both importers resolved the same DB and Query Core 5.104.1 peers. Only four packages were added: the two pins above, `@tanstack/db-ivm@1.0.0-rc.1.6` and `@tanstack/pacer-lite@0.3.0`. pnpm also sorted manifest keys and normalized whitespace. Lock SHA-256 before/after cleanup: `d2f5bb493a07885710c782d93fd90d9f618ac2a98997a20d07dcde3014f9066a`. With pins: `323198313a47b6a5e281ad5d3f3ff9a655017f1e495d3ab4752a1057cb582f0a`.

### Paired results

Each column uses the retry revision above. The two processes used the same scenario sequence, fresh Stores and in-memory app instances per variant. Each case created fresh authors. A owns tagged X and untagged Y; B owns Beta. The harness used the [article test](../../apps/realworld/test/article.test.ts) router, jsdom and in-process RPC transport. The baseline loaded the real component. Only the trial substituted its test module for My articles. Both used the existing settings Page, editor, Table markup, feed, detail and service implementations. The router scopes Query per page, not one persistent client across navigation. The collection used the supplied client, not a second client. Baseline count 0 below means no **collection** observer, not no Query activity.

| Scenario / viewer | Baseline: 10 passed, 5 failed | Trial: 12 passed, 3 failed |
| --- | --- | --- |
| Read / A | `/settings` hydrated Y, X with links to their slugs, 0 selected, 0 browser calls. Empty state and 101 rows passed. | Same order and calls. One collection observer after hydration, 0 after disposal. 101 rows through `Many 0`. Updated each of settings A, settings B, another scope and a feed page in one client without changing the others. |
| Table / A | Published, Favorites, Title, filtered select-all, clear and no match passed. | Same. A favorite moved X ahead of Y. No new controls or styling. |
| Editor / A, no delayed read | Both unchanged-slug `XRAYKeep` and renamed `Zebra New` passed. | Same. Correct detail URL/title, one current title in feed and settings, no old title on those checks. No manual reload. |
| Mounted rename / A, X selected or unselected | **2 failures.** Old X still matched the filter. Clearing it showed old X and Y, including the old link. | Both passed with an explicit test acknowledgment after `ArticlesApi.update`. Filter removed X. On clear, Y sorted before Zulu. After acknowledgment and late list/adapter release, exactly Y and new X selected if both started selected, otherwise only Y. No duplicate or old row. This bridge was not an automatic editor notification. |
| Mounted unchanged slug / A | **Failed.** Local rows still showed `XraySame` at acknowledgment and after late completion. | **Failed.** `XRAYSAME` appeared, then reverted to `XraySame` when the older `ArticleRecord.find` completed. |
| Late adapter after real editor / A, unchanged slug | **Failed slot assertion.** Settings kept `XRAYSTABLE` but the record reverted to `XrayStable`. | **Failed slot and visible title.** Settings also reverted to `XrayStable`: one stale row, zero copies of the accepted title. This is a visible regression against the baseline. |
| Late adapter after real editor / A, new slug | **Failed.** The old `xrayafter` slot returned. Settings still showed `Published After`. | **Failed.** Same slot revival after the mounted guard was gone. One current row, no duplicate in settings. In both real-editor races, subsequent detail and feed navigation showed the accepted title. |
| Delete X, refuse Y / A | Both rows stayed pending. Only Y started initially, so releasing X first did not force parallel settlement. On completion Y alone stayed selected with `article is not yours`. | Both calls started and both rows disappeared while pending. X stayed in the Identity Map until acceptance. X-first left no visible rows until Y returned. Y-first restored Y before X completed. Both ended with only Y selected and a slug-specific `Forbidden` error. |
| Filter and retry / A | With the X filter, settled list empty. Clearing showed Y once. | Same. Both variants changed sort during the wait. In all three mixed runs per variant, before retry `ArticlesApi.get` returned `NotFound` for X and success for Y; `ArticlesApi.list` excluded X and included Y. The third delete targeted only Y and cleared selection and errors. These were service reads, not a separate rendered feed/detail visit before retry. |
| Switch A to B to anonymous to A | B saw Beta only. A returned to Y, X. Neither inherited selection or error. | Same. A had a refusal and a delayed retry released as B. Old observer count 0, signed-out count 0. Direct non-author delete returned `Forbidden`; anonymous service test returned `Unauthorized`. The harness changed session cookies. It did not exercise a second completion released only after returning to A. |

**Failure reproduction:** Start an `ArticleRecord.find` through [ArticleAdapter](../../apps/realworld/modules/articles/infrastructure/index.ts). Hold the successful `ArticlesApi.get` response before returning it to the adapter. Save through the real editor, visit detail, `/` and `/settings`, then release the older response. Compare the old slot, title and link before navigating again. [findOf](../../packages/model/src/adapter.ts) decodes and calls `ingest` without checking the write tick used by [list ingestion](../../apps/realworld/modules/articles/application/record.ts). The underlying race occurs in both variants. The trial renders the stale record where the baseline still displays its Loader snapshot. A membership-only collection cannot guard that write by itself.

### Temporary diff and maintenance comparison

All paths below describe discarded files or test additions. The [baseline Table](../../apps/realworld/app/%28guarded%29/settings/_my-articles.tsx) and production modules were never edited.

- **Removed:** the test variant replaced `useLocal(loaded)` and the post-partition success filter. Net recurring tasks removed: **0**. Query membership edits, ordered rollback and selection repair replaced this work.
- **Retained:** the Loader and `enter`, `ArticleRecord` as sole field owner, the existing service and editor writes, Table rules, error rendering, invalidation and viewer lifecycle. `apps/realworld/test/my-articles-trial.test.ts` ran the 15 cases per variant above. A miss and a typed `NotFound` went through the actual adapter in the harness, not an automatic Table recovery path.
- **Added:** `apps/realworld/test/my-articles-trial.tsx` projected `{slug, order}` under `['articles', 'settings', 'all', viewer]`. Client `useEffect` subscribed to an ordered live query, kept Table data references stable, then unsubscribed and cleaned up both collections. A mounted acknowledgment remapped selected slugs and watched retired slots. Each delete needed an attempt token, active scope, membership hide/restore, accepted-record eviction, invalidation and per-slug error tracking. Errors were published after both calls settled. A prior refusal-first version left retry disabled. The projection had a fail-fast unexpected-fetch sentinel, not a general refetch implementation.
- **Additional tests:** `packages/query/src/__tests__/collection-trial.test.ts` exercised actual collection emissions `[y,x]` to `[x]`, one supplied client, 0 fetches, cleanup, independent attempts, late retry and teardown (2 passed). The extra [model test](../../packages/model/src/__tests__/adapter.test.ts) covered an empty slot, shared typed failure, interruption and a late answer after disposal (5 adapter tests passed). The extra [identity test](../../apps/realworld/test/identity.test.ts) covered direct service authorization (26 passed). Account switching under pending work ran in the paired harness.

### Verification and decision

The missing subscription, empty component and inert delete controls failed before implementation. Early harness runs timed out at 50, 30 and 20 seconds before the first request. Deferring the test import out of the mock factory fixed startup. Waiting for all work while holding a request also caused `FlushTimeout`; the harness sampled pending state before releasing the gates, then flushed. The final paired runs retained the failing assertions.

- Forced [quickstart](quickstart.md) Turbo checks used `--force --continue --env-mode=loose` with a restricted environment, no cache hits. Package tasks 12/12 passed, including type checks and the unmodified online Query consumer test. Core 29, UI 193, Table 1, model 23, Query 24 passed.
- Realworld with the trial: 24/25 tasks passed. Type check passed. 308 tests passed, 3 failed (the three stale-read cases above), 2 skipped (Postgres and its realtime broker). No live service was configured.
- `pnpm --filter realworld check` failed identically before pins, during the trial and after removal. Eight `UnhandledError` diagnostics: `Unauthorized`, `NetworkError`, `DecodeError` and `ValidationError` on both `app/(home)/page.tsx:6` and `app/(home)/tag/[tag]/page.tsx:7`. The Home error page was absent in this snapshot. No suppression or workaround.
- Restored the two manifests, lockfile, adapter and identity tests, removed the three temporary files and ran a frozen install (four packages removed). Forced build 24/24 and the same 97 focused tests passed. The restored Realworld `test typecheck` run passed 25/25 tasks uncached: 295 tests passed, 2 skipped (Postgres and its realtime broker), 0 failed. Settings Page, My articles, four package entry points and five Migrations matched the shared sources.

**Decision: retain phase 3.** SC-001 failed. The mixed-delete and tested account transitions support SC-002 within the limits above. SC-003 independently rejects equivalent replacement work. T011 and T012 remain incomplete: the trial did not protect the canonical slot across delayed reads or provide an automatic acknowledgment bridge. The tests expose the failure; they do not justify adding a second field cache, changing shared model behavior or rolling out the collection.
