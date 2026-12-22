# Quickstart: locale domains

Run from the repository root after implementation. Use Node 24, pnpm 11.1.3 and a clean local test environment. No external service is required. The focused run uses the test cases specified in [the plan](plan.md), including new cases that do not exist on the baseline.

```sh
pnpm install --frozen-lockfile
pnpm turbo run build --filter=realworld^...
pnpm --filter realworld exec vitest run test/locale-domains.test.ts test/i18n.test.ts test/article.test.ts test/page-cache.test.ts test/build.test.ts
```

## Verify [the contract](contracts/interface.md)

Before enabling mappings, run the foundation isolation tests in `packages/start/src/__tests__/start.test.ts`. Seed a path-only copy. Request identical paths on each host twice. Require two distinct initial renders, correct same-host reuse, no legacy hit and separate HTML and Loader data. Check anonymous revalidation and zero store access for Sessions or incomplete tuples.

1. The planned locale-domains test uses app.fetch with https://en.conduit.test and https://de.conduit.test, without DNS. Configure the English and German variables from the contract and create Test. Exercise each article by direct load and from Home with the opposite preference. Verify the four language, canonical, link and document results. Switch twice with ?ref=feed&tag=a&tag=b and compare the complete returning address.
2. Request /de/article/test?ref=mail on both hosts. Expect one redirect to the German unprefixed URL. Request /articles/test on both: only German redirects. Request signed-out /settings on both: login stays on the same host. Disable mappings and verify /de and /de/login. Check duplicate normalized hosts fail startup and unknown hosts fail before redirect or cache access, including through the built Node adapter.
3. Alternate Home requests in both host orders. Sign in separately on each host. Publish Lake between rounds. For each order check 12 primary visits (two hosts, three visitors, two rounds). All six later visits must include Lake. Confirm no shared hit crosses hosts, including equal paths with distinct queries.

For shared content, run Ada, Ben and a signed-out visitor in both orders before and after anonymous revalidation. Only Ada favorites River. Compare header, viewer and favorite state in HTML and decoded Loader data. Expect no account or Session values in public responses. Assert zero Shared page reads and writes for both Sessions and `Cache-Control: private, no-store`. Inspect the revalidation request for absence of credentials.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=@sleekstack/router...
pnpm turbo run test typecheck --filter=@sleekstack/i18n...
pnpm turbo run test typecheck --filter=sleekstack
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

Require exit status zero for every check. The tests themselves assert the expected negative cases. Do not mark the roadmap item complete on a skipped check.
