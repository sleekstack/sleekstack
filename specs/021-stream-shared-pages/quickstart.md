# Verify 021 after implementation

Use Node 24 and pnpm 11.1.3 from the repository root with 002 and 020 implemented. Use isolated SQLite and a controlled Loader, not wall-clock delays. See [delivery contract](contracts/interface.md) and [attempt states](data-model.md).

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/ui... --filter=@sleekstack/router... --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/page-cache.test.ts test/build.test.ts
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

Check that the suites exercise these cases:

1. Clear Home and travel separately. Hold the list. Read the body incrementally until the header and Loading page arrive, without awaiting the full text. Require no River and no stored result. Start another visit while pending; it must not receive a saved shell.
2. Release River. Drain and parse the document, apply swaps and hydrate. Compare the next warm visit: one list, same article IDs and values in decoded Loader data, one final title, description, canonical and each Open Graph property. Assert no additional fetch on warm replay. Repeat through the built server with CSP enabled.
3. Reset for each cancellation, socket close, Loader failure, interrupted boundary, missing result before shell (404) and after shell (sent status, missing content), redirect and cookie write. No attempt stores a copy. The next good visit completes. Verify a cancelled reader releases its source.
4. Hold the old travel result, publish Lake and read again before and after the old stream ends. Both reads include Lake. Repeat 020's stale and forced preparation cases without a client to drain the refresh.
5. Only Ada favorites River. Visit both paths as Ada, Ben and signed out before and after anonymous revalidation. Repeat in reverse order per language (12 visits per order). Compare header, viewer and favorite in markup and decoded transfer. Sessions bypass all Shared page operations with `private, no-store`. Public responses show sign-in, no viewer or Session secrets and false favorite.
