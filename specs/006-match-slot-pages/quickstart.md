# Verification: 006-match-slot-pages

Run from the repository root after implementation. Implement 001 first. Use current Node 22 LTS with `node:sqlite`, pnpm 11.1.3 and the local test databases. No external service is required. Turbo builds workspace dependencies first. The focused Vitest command repeats the acceptance suites for diagnosis.

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/router...
pnpm turbo run test typecheck --filter=@sleekstack/ui-vite...
pnpm turbo run test typecheck --filter=@sleekstack/analyze --filter=sleekstack
pnpm turbo run build --filter=realworld
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/feed.test.ts test/page-cache.test.ts test/i18n.test.ts test/build.test.ts
pnpm turbo run test typecheck build --filter=docs
```

## Acceptance checks

Use the cases below as assertions in the named suites. See [contract](contracts/interface.md) and [state rules](data-model.md).

1. Run the Vite routes tests in both eager and lazy modes. Compare owner, default, dynamic, static and splat matches. Assert no ordinary Slot in the main route table. In Vite reject missing owners, equivalent patterns and unsupported exports. In Analyzer reject stale inventory, missing imports, unsatisfied services and uncaught errors. In router tests verify nested pathless owners, scoped decoded params, rewritten paths, unchanged main Loader keys and Metadata, and no content without a match or default.
2. In `feed.test.ts` publish travel and food articles. Compare the direct response, hydration and a Home click for each tag. Expect one matching sidebar and feed. Repeat with an empty tag, a query change and a Locale segment. A Slot-only address and an unknown main address must still give 404. Repeat the two tags, empty feed, default and unknown address on the Standalone server.
3. Navigate Home, travel, food, Back, Back, Forward. Expect travel, default, travel. Hold a tag Loader with a controllable promise, return Home, then release it. Neither region changes. Repeat with a newer pending visit: its Loading page must stay until that visit settles.
4. Sign in as a follower. Open an article from Your Feed, go Back, reopen and reload. Expect 1, 0, 1, 0 modals. Check a fresh full article and no home Slot outside its layout. Compare HTML and Loader payloads for two accounts and a guest before and after signed-out revalidation. Session responses bypass both cache reads and writes and stay private, no-store. Public HTML and Loader payloads contain no private fields.

Require exit code zero, no Analyzer diagnostics and all listed assertions. Passing an older suite without the new cases is not evidence for this feature.
