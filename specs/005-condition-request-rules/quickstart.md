# Verification: 005-condition-request-rules

Run from the repository root after implementation. Use current Node 22 LTS with `node:sqlite`, pnpm 11.1.3 and the local test databases. No external service is required. Turbo builds workspace dependencies first. The focused Vitest command repeats the acceptance suites for diagnosis.

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/server.test.ts test/auth.test.ts test/page-cache.test.ts test/article.test.ts
pnpm turbo run test typecheck build --filter=docs
```

## Acceptance checks

Use the cases below as assertions in the named suites. See [contract](contracts/interface.md) and [state rules](data-model.md).

1. In `server.test.ts` publish `sample`. Request `/articles/sample?ref=mail&tag=a&tag=b` on `LEGACY.example:8080`, `read.example` and `legacy.example.other`. Only the first returns 308. Check the exact Location, including both tag entries. In the start suite compete two redirects with a rewrite, swap order and expect 308 then 307. Retest rules without conditions.
2. On the article, send `x-edition` with `partner`, absent, `public` and `Partner`. Expect one label only in the first case. Test a wrong path, two required headers, empty versus absent values and conflicting output name case. Check repeated values against the complete Fetch value. The later value wins for ordinary fields; unrelated fields and security and Session controls survive conflicting rules.
3. Cross both hosts with matching and missing edition on `/read/sample?ref=mail&tag=a&tag=b`. Expect one article and three Home results. Inspect the routed Request, original-path headers, alias marker and hydrated address. In `article.test.ts` hydrate all four results. No target rescan, second redirect or lost query. In start tests reject off-origin rewrites and verify method, body and headers reach Middleware unchanged. Repeat after warming Home without the label.
4. Rewrite a test alias to Settings. Signed out, expect login and no private fields. Check signed-in access and compare warm Home responses for a guest and two accounts before and after Session-free revalidation. Alternate matching and missing headers on a test-only Home rule. Check no label leaks, no private HTML or Loader data in shared responses, and Session cache read/write bypass with private, no-store. Do not rely on external DNS: use the test app’s Fetch Request URLs.

Require exit code zero, no Analyzer diagnostics and all listed assertions. Passing an older suite without the new cases is not evidence for this feature.
