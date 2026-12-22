# Verification: 008-table-cell-components

Run from the repository root after implementation. Use current Node 22 LTS with `node:sqlite`, pnpm 11.1.3 and the local test databases. No external service is required. Turbo builds workspace dependencies first. The focused Vitest command repeats the acceptance suites for diagnosis.

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/table...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/article.test.ts test/auth.test.ts
pnpm turbo run test typecheck build --filter=docs
```

## Acceptance checks

Use the cases below as assertions in the named suites. See [contract](contracts/interface.md) and [state rules](data-model.md).

1. In the package suite render function-only and mixed tables with identical data. In `article.test.ts` first use two articles for SC-001. Follow each link from a fresh Settings render before and after hydration. For the interaction trace publish Alpha, Alpine and Beta with different dates and favorites. Capture the function-only trace before changing Settings. Open Settings as their author. Check raw response row tokens before DOM parsing, parsed DOM and hydrated DOM. Each row has only four direct cells and each control remains in its original cell. Check node identity, no hydration errors, and correct title links.
2. Select Alpha. Sort Title, Published and Favorites in both directions. Check the active header’s aria-sort, inactive headers, order, title/date/count tuples and selected slug after each click. Compare against the function-only sequence. Repeat with equal titles and distinct slugs.
3. Start with no selection. Filter `Al`, select all, clear. Expect only Alpha and Alpine selected. Filter to no matches; expect the empty message outside the table and no way to change hidden selection. Clear again and check the same two slugs and no duplicate controls. Compare both renderer modes after every filter and selection step as well as each sort.
4. Refuse one of two deletes in the test app. Expect only the successful article removed, the refused one selected and its error visible. Verify signed-out Settings still redirects and a second account cannot delete the author’s article.

Require exit code zero, no Analyzer diagnostics and all listed assertions. Passing an older suite without the new cases is not evidence for this feature.
