# Quickstart: Verify record consistency

Use the repository's Node and pnpm versions, installed workspace dependencies and current workspace builds. Run from the repository root. If Model output is stale, refresh it first with `pnpm --filter @sleekstack/model build`. Conduit consumes built packages.

## 1. Check the Record Adapter

```sh
pnpm --filter @sleekstack/model test src/__tests__/adapter.test.ts
pnpm --filter @sleekstack/model test
```

The tests hold replies until after a push or eviction. Check both completion orders, zero stale notifications, wrong-id rejection, independent Stores and preserved failures. The six regressions are part of the package total.

## 2. Check Conduit

```sh
pnpm --filter realworld exec vitest run test/article-consistency.test.ts test/records.test.ts test/article.test.ts test/my-articles.test.ts
```

1. In the edit, rename and delete cases, check the record immediately after acknowledgement, after releasing the list and after each lookup. Unrelated reads and later slug reuse must succeed.
2. Enter a prefetched page after a rename. Expect the old slug absent, the new title saved and the unrelated article present.
3. Check the editor rename and article owner deletion. In Settings, accept one deletion and refuse another. Only the refused row stays selected. Entering the earlier result must not restore the accepted deletion.

Compare the [contract](contracts/interface.md) with the [recorded evidence](acceptance.md). No external database or timing sleeps are needed to force the races.
