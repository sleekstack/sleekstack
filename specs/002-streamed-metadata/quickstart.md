# Verify streamed articles

Run after implementation from the repository root with Node 22.20+, pnpm 11.1.3 and local SQLite. Install with `pnpm install --frozen-lockfile` on a fresh checkout.

```sh
pnpm turbo run build --filter=realworld^...
pnpm --filter @sleekstack/ui exec vitest run src/__tests__/stream.test.ts src/__tests__/head.test.ts src/__tests__/hydrate.test.ts
pnpm --filter @sleekstack/router exec vitest run src/__tests__/stream.test.ts src/__tests__/navigation.test.ts
pnpm --filter realworld exec vitest run test/server.test.ts test/article.test.ts test/build.test.ts
```

Use the [stream model](data-model.md) and [HTTP contract](contracts/interface.md) as the oracle. Tests must read the shell before releasing a held article, not inspect only `response.text()`.

1. Create a published article with distinct title and description containing HTML-sensitive characters. Record the blocking render's title, description, canonical and each Open Graph value. Use `/article/:slug` for the blocking render. Delay the same article two seconds on `/article/:slug/stream`. Expect layout and Loading page first.
2. Hold the app module but allow the fixed swap script in the test document. Release the Loader. Check article content and one of each expected Head key before and after hydration. Verify unrelated layout tags survive. Replay a chunk, run the leftover-template path and compare the CSP hash to the emitted script.
3. Use the same absent slug with a known pre-shell NotFound and with a gated post-shell NotFound. Expect 404 then 200. Both end with one missing Page, no Loading page or article Metadata, and a working Home link. Verify no second document request for the replacement.
4. Inject a non-missing failure and expect the Error page. Abandon a delayed document before releasing it. Confirm the new title never changes. Check nested out-of-order boundaries and cancellation.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/ui... --filter=@sleekstack/router...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```
