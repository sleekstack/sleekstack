# Verify 020 after implementation

Use Node 24, pnpm 11.1.3 and the repository root. Tests use isolated SQLite, not a running site. See [policy](contracts/interface.md) and [deadlines](data-model.md).

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/cache... --filter=@sleekstack/router... --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/page-cache.test.ts
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

Require the following assertions in the package and realworld suites. Existing tests alone do not prove the new behavior. Verify 019 preparation and blocking expiry with only `pageVersions.read` and `pageVersions.commit`. Reject positive stale allowance when any of `claim`, `renew` or `release` is missing. Test the replacement gate with a recording store before enabling refresh.

1. Prepare at test-clock second 0. Check no work at 59. Hold refresh at 60, issue ten GETs, and require ten old responses and one refresh before release. Refresh travel independently. Change River's favorite count, release and compare HTML and decoded transfer. Measure the next 60 seconds from completion.
2. Reset. Fail at 65. At 89 retry with a held render. At 90 verify the next GET waits or errors, never returning old content. Repeat with no prior copy, zero allowance, a redirect and a cookie write. Test a failed Loader even if the component renders fallback HTML.
3. Reset. At 70 publish Lake tagged travel while the previous refresh waits. Read Home and travel before and after releasing it. Both must include Lake. Repeat across searches, configured origins and languages. Run memory and SQLite tests, including competing database clients and interrupted ownership.
4. In a separate run only Ada favorites River. Visit `/` and `/tag/travel` as Ada, Ben and signed out before and after anonymous revalidation. Reverse order and repeat per language (12 visits per order per language). Assert header, decoded viewer, visible and encoded favorite state. Both Sessions must show `private, no-store` and zero Shared page operations. Public responses must show sign-in, null or absent viewer, false favorite and no private identifiers or Session values.
