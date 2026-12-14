# Quickstart: prerender locales

Run from the repository root after implementation. Use Node 24, pnpm 11.1.3 and a clean local test environment. No external service is required. The focused run uses the test cases specified in [the plan](plan.md), including new cases that do not exist on the baseline.

```sh
pnpm install --frozen-lockfile
pnpm turbo run build --filter=realworld^...
pnpm --filter realworld exec vitest run test/page-cache.test.ts test/i18n.test.ts test/site-files.test.ts test/build.test.ts
```

## Verify [the contract](contracts/interface.md)

Before US1, run the cache and start contract tests. Instrument store resolution, reads and commits. Require zero access for Sessions and known private, failed or cookie-setting responses. Check final Session headers are private, no-store. Verify fresh anonymous services without Cookie or Authorization during discovery, live and prepared rendering and revalidation. Inject late private headers, Set-Cookie, failure, non-200 status and missing or partial completion. Require zero commits. Use a confirmed complete public 200 as a positive control.

Pause a live miss and a prepared render separately after `pageVersions.read`. Assert the read transaction has ended. With the renderer still paused, require a second connection to the same SQLite file to complete invalidation within a bounded timeout. Fail on timeout or database busy. Release the barrier in cleanup. Assert strict `false` and no obsolete write. Race two commits from one revision without invalidation: expect exactly one `true` and one `false`. A store defect must not return `false`.

1. Use page-cache.test.ts with its isolated database. Publish River tagged travel, favorite it only as Ada, and call app.prerenderReport at the configured origin. Assert stored outcomes for /, /de, /tag/travel and /de/tag/travel. Check first-hit counters show no new render. Compare each wrapped document with a fresh live render for language, title, description, canonical and Open Graph URLs. Reverse visit order. Set direct Home preference to English before counting hits.
2. Hold an older German tag render after it reads River. Publish Lake with travel. Check all four next visits see Lake. Release the blocked render and verify Lake remains. Assert the late commit returns `false`; only app.prerenderReport maps it to failed with reason invalidated. Run this race against memory and two database store instances sharing one SQLite database. Include two queries and an unrelated tag to verify invalidation scope.
3. Prepare one selected empty tag and force one German render to fail. Check the empty feed is localized and stored, the failed path is named on stderr with nonzero CLI status, and its English sibling remains available. Repeat with a cookie, redirect and truncated stream. The CLI test must check the list of successes as well as failures.
4. Check 12 primary live visits per language in each order (two paths, three visitors, two rounds). Confirm the English and German variants have distinct identities and one invalidation tag per neutral path.

For shared content, run Ada, Ben and a signed-out visitor in both orders before and after anonymous revalidation. Only Ada favorites River. Compare header, viewer and favorite state in HTML and decoded Loader data. Expect no account or Session values in public responses. Assert zero Shared page reads and writes for both Sessions and `Cache-Control: private, no-store`. Inspect the revalidation request for absence of credentials.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=@sleekstack/cache...
pnpm turbo run test typecheck --filter=@sleekstack/router...
pnpm turbo run test typecheck --filter=sleekstack
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

Require exit status zero for every check. The tests themselves assert the expected negative cases. Do not mark the roadmap item complete on a skipped check.
