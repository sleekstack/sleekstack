# Verify guarded requests

Run after implementation from the repository root with Node 22.20+, pnpm 11.1.3 and SQLite. On a fresh checkout run `pnpm install --frozen-lockfile`.

```sh
pnpm turbo run build --filter=realworld^...
pnpm --filter @sleekstack/start exec vitest run src/__tests__/start.test.ts src/__tests__/discovered.test.ts
pnpm --filter realworld exec vitest run test/server.test.ts test/auth.test.ts test/article.test.ts test/i18n.test.ts test/page-cache.test.ts
```

Use the [request order](data-model.md) and [path matrix](contracts/interface.md). Count calls to the restricted function in the test, not all viewer lookups. Inspect redirects without automatic following.

1. With no Session, request each of the five guarded paths with and without `/de`. Expect ten single checks and localized 302s. Create article `sample`. Both public article URLs must return the article with zero checks. The German response must report `de`.
2. Exercise query, near matches, overlapping patterns, a configured rewrite and a terminal redirect. Check the original redirect and the followed request separately. Compare unrestricted behavior with no options and no matches with an empty list. Send a direct Home GET with German preference and `Sec-Fetch-Site: none`. Expect `/de`.
3. Create two accounts with different articles. Open Settings directly and through `startRouter` as each account and signed out. Inspect HTML, encoded Loader data and rendered My articles. Only the owner sees their data. Expire a Session before following Settings and expect login without private output. Call the protected method directly without authorization and expect refusal.
4. Check `Cache-Control: private, no-store` and no Shared page reads or writes for Session pages. Repeat the two-account and signed-out comparison before and after signed-out revalidation.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```
