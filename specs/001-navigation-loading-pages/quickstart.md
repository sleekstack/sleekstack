# Verify browser Loading pages

After implementation, use Node 22.20+ and pnpm 11.1.3 from the repository root. Tests use local SQLite and jsdom. Run `pnpm install --frozen-lockfile` on a fresh checkout.

```sh
pnpm turbo run build --filter=realworld^...
pnpm --filter @sleekstack/ui-vite exec vitest run src/__tests__/routes.test.ts
pnpm --filter @sleekstack/router exec vitest run src/__tests__/navigation.test.ts src/__tests__/loader.test.ts src/__tests__/boundary.test.ts src/__tests__/intercept.test.ts
pnpm --filter realworld exec vitest run test/feed.test.ts test/auth.test.ts
```

Compare with [visit state](data-model.md) and the [interface](contracts/interface.md). Use controlled Loader gates and a two-second test clock interval, not a production delay.

1. Start on an article. Follow Home, then a tag link. Repeat with Back and Forward. Before release, assert one `Loading…`, no old article and the same usable header node. Release and check the selected articles. In a nested fixture expect only the deeper Loading page.
2. Fail Home and tag separately. Expect the Error page, no loading text, then one Try again returns the requested feed without reload or extra history entry.
3. Interrupt with Back, another link and A/B/A. Release the old read as success and failure both before and after the winner. Compare DOM, URL, history key and length, scroll and reported errors. No stale change is allowed.
4. Check ready and no-fallback Pages, hover, redirect, missing, signed-out Settings, Slot and rewrite regressions. Confirm subsequent feed pagination still retries locally.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/router... --filter=@sleekstack/ui-vite...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```
