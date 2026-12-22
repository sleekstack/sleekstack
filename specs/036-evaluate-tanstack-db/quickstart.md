# Verify 036

Run from the repository root with Node 22, pnpm 11.1.3 and the provisioned workspace. Use local SQLite and leave Postgres test URLs unset. The baseline needs no collection dependency.

```sh
pnpm turbo run build --filter=realworld
pnpm --filter realworld exec vitest run test/article.test.ts -t 'my articles in settings' --reporter=verbose
pnpm --filter realworld exec vitest run test/records.test.ts test/feed.test.ts test/identity.test.ts
pnpm --filter @sleekstack/table exec vitest run src/__tests__/table.test.tsx
pnpm --filter @sleekstack/model exec vitest run src/__tests__/adapter.test.ts src/__tests__/record.test.ts
pnpm --filter @sleekstack/query exec vitest run src/__tests__/client.test.ts src/__tests__/ui-hydrate.test.ts
```

Expect existing Table, Record Adapter, Query and app checks to pass. They do not prove collection compatibility.

## After the paired trial exists

Use the isolated candidate versions in [research](research.md). Provide a fresh Store and one scoped Query client per run. Use the same seed and deterministic service delays for baseline and trial. These two focused files are proposed, not current tests.

```sh
pnpm --filter @sleekstack/query exec vitest run src/__tests__/collection-trial.test.ts --reporter=verbose
pnpm --filter realworld exec vitest run test/my-articles-trial.test.ts --reporter=verbose
pnpm turbo run test typecheck --filter=@sleekstack/query... --filter=@sleekstack/model... --filter=@sleekstack/table...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
```

1. Seed A with tagged and untagged articles, including X and Y in the feed, and B with a distinct article. Include a separate 101-row run to check the Loader boundary. Compare server markup and hydration with no duplicate fetch.
2. Open settings, sort, filter and select visible rows. Edit X through the editor. Follow links to detail, feed and settings without reload. Repeat with a slug change and release a stale response last. Check the [contract](contracts/interface.md) for active filter and ordering cases.
3. Delay the selected X and Y deletes. Inspect pending rows. Accept X and refuse Y, then reverse response order on fresh data. Check both detail reads and feed before retrying Y. Repeat with a filter hiding Y and clear it.
4. Switch to B during an A request, release the response, sign out and return. Check isolation and observer cleanup. Record differences and the maintenance comparison. Missing scenarios or no net removal mean retain phase 3. Remove the trial and rerun baseline checks.
