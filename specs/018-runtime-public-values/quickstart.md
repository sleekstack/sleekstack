# Quickstart: runtime public values

Run from the repository root after implementation. Use Node 24, pnpm 11.1.3 and a clean local test environment. No external service is required. The focused run uses the test cases specified in [the plan](plan.md), including new cases that do not exist on the baseline.

```sh
pnpm install --frozen-lockfile
pnpm turbo run build --filter=realworld^...
pnpm --filter realworld exec vitest run test/build.test.ts test/mail.test.ts test/article.test.ts test/site-files.test.ts test/architecture.test.ts test/page-cache.test.ts
```

## Verify [the contract](contracts/interface.md)

1. In build.test.ts build once with PUBLIC_CONDUIT_URL=https://build.example. Launch the same dist/server/index.js with separate temporary databases and Mail directories. Run once with selection absent and a changed environment, then with SLEEK_RUNTIME_PUBLIC=PUBLIC_CONDUIT_URL at https://east.example and https://west.example. Use matching transport pins or omit them. Compare asset hashes to prove no rebuild.
2. Register a reader, request a reset and inspect captured Mail, not an external mailbox. Publish River. For each deployment compare the reset origin, canonical, og:url, og:image and the destination after browser navigation from Home. Use the actual document payload in jsdom at the matching public URL. Expect build.example by default and the selected host otherwise. Changing Host must not change the result.
3. Supply distinct unselected PUBLIC_UNUSED and secret sentinels. Search raw documents, decoded transfer, navigation data and assets for both across anonymous, Ada and Ben visits. Expect zero matches. Verify an escaped closing-script sequence cannot add markup in the serializer test. Run three invalid starts: select CONDUIT_SECRET, omit the selected origin, then supply an origin with credentials. Each must exit before listening or sending Mail, name the key and omit the value from both output streams.

For shared content, run Ada, Ben and a signed-out visitor in both orders before and after anonymous revalidation. Only Ada favorites River. Compare header, viewer and favorite state in HTML and decoded Loader data. Expect no account or Session values in public responses. Assert zero Shared page reads and writes for both Sessions and `Cache-Control: private, no-store`. Inspect the revalidation request for absence of credentials.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=@sleekstack/ui-vite...
pnpm turbo run test typecheck --filter=sleekstack
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

Require exit status zero for every check. The tests themselves assert the expected negative cases. Do not mark the roadmap item complete on a skipped check.
