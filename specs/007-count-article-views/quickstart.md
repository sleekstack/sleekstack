# Verification: 007-count-article-views

Run from the repository root after implementation. Use current Node 22 LTS with `node:sqlite`, pnpm 11.1.3 and the local test databases. No external service is required. Turbo builds workspace dependencies first. The focused Vitest command repeats the acceptance suites for diagnosis.

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/router...
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run build --filter=realworld
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/views.test.ts test/article.test.ts test/feed.test.ts test/articles.test.ts test/rest.test.ts
pnpm turbo run test typecheck build --filter=docs
```

## Acceptance checks

Use the cases below as assertions in the named suites. See [contract](contracts/interface.md) and [state rules](data-model.md).

1. Use `views.test.ts` with its temporary SQLite database. Create a target and a control. Set the target to 12, query by id without opening a Page, then request the article once. Verify the label, response before the gated write, then release it and wait for 13. Hydrate that same response. No extra RPC or write. Check zero separately.
2. From Your Feed hover ten times across two links. Wait for preparation and verify no writes. Open only the target modal. Expect Views: 13 and then 14 in Db. Separately check Views: 0, unprepared modal and full opens, and prepared full opens. Back adds nothing. Reopen without hover and reload: each adds one. A signed-in Global Feed click adds one; a favorite and both editor entry paths add none.
3. Register the same key twice and release twice in one direct scope and one browser scope separately. Each dispatches once. Re-register after release or cancellation: no dispatch. Send two simultaneous successful requests with the same Session. Wait for exactly two additional views, none on the control. Use a completion signal or bounded `vi.waitFor`, not a fixed sleep. Check that editing the slug cannot redirect a pending write to a different article.
4. On both surfaces, gate a successful write and separately gate a failing write. Verify readability before release, +1 on success, +0 on failure and no retry. Reject a browser dispatch without losing content. Test malformed RPC input, missing article, failed render, interrupted navigation and a late Loader after Back. Include malformed nested Article data and a superseded modal mount. No increment for any unsuccessful opening. Check unchanged Article Schema, REST and editor results. Only the reading result wraps Article with id and views. No counting identity is added.

5. Test the public RPC separately with a fresh target. Reject fractional or nonpositive ids, amounts, totals and reader fields before scheduling. Missing or unpublished targets add nothing. Two independent valid calls without opening a Page can add two. This demonstrates the trust limit, not two human reads. Check no reader key is stored or used for deduplication.

6. In `views.test.ts`, use two published articles A and B with distinct ids, bodies and totals (12 and 40). Trace the reading query: one statement must return content, id and count. Pause after it selects A but before rendering. Rename A and assign its former slug to B, then resume. Expect A’s body, Views: 12, A at 13 and B still at 40. Repeat with A deleted before the write: B stays at 40. A fresh request for the reused slug must now show B and increment only B.
7. In `article.test.ts` and `feed.test.ts`, reset the fixtures for each full and modal case. Prepare A, reassign the slug to B before opening and expect B’s body, Views: 40 and only B +1. Repeat with A’s prepared response released after B mounts. It must not replace B. With no replacement, expect not-found and no increment. Assert one fresh `readArticle` per opening, none on hover, hydration or editor entry, and no separate article fetch for reading.

Require exit code zero, no Analyzer diagnostics and all listed assertions. Passing an older suite without the new cases is not evidence for this feature.
