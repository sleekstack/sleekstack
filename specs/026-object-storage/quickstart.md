# 026 validation after implementation

These are future checks, not a deployment procedure. Start only after the roadmap gate is met. Use the repo Node and pnpm versions, a writable temporary directory and loopback sockets. No Docker, AWS account, remote endpoint or developer credentials. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm turbo run build --filter=realworld^...
pnpm --filter @sleekstack/storage exec vitest run src/__tests__/storage.test.ts src/__tests__/s3.test.ts src/__tests__/preview.test.ts
pnpm --filter realworld exec vitest run test/storage-parity.test.ts test/responsive-images.test.ts test/identity.test.ts test/articles.test.ts
```

## Isolation and acceptance

1. Start two fixtures concurrently in the parity test. Each binds `127.0.0.1:0`, uses its own temporary root, private test container, dummy keys, client and fresh SQLite database. Write different bytes at the same key. Rebuild one app against its original database and endpoint. Expect its bytes only. Force a setup or test failure and verify clients, listeners and temporary roots are released. Never use a URL from the shell. Run disk cases with a separate empty root, no S3 settings and no S3 startup. Assert S3 creates no app Upload directory.
2. **US1, SC-001/003:** On each driver set A and B avatars, render a comment and request both resize formats. Replace A through Settings, reload, compare bytes and inspect backing keys. B stays intact. Repeat with foreign owner, bad bytes, oversize, interrupted write, lost PUT acknowledgement and failed SQL commit. Expect the previous image, no readable partial and no orphan after retry. Check standalone POST and Form fallback.
3. **US2, SC-001/002:** Publish blue, stage red. Request separate original, WebP and AVIF links via [the contract](contracts/interface.md). Set the test clock to expiry minus 1 ms, exactly expiry and plus 1 ms. Expect 200, 404, 404, all private/no-store. Check wrong user, visitor, missing/changed/duplicate fields, encoded aliases, raw keys and direct variant paths. No private bytes. Verify the live image stays blue through failed publication. Check Shared responses before and after revalidation and inspect exports.
4. **US2, SC-003:** Publish red, remove and republish, then delete a different covered article. Check old links, original and derived objects, including a concurrent resize and failed deletion followed by retry. Expect no retired bytes and no deletion of a referenced image. Compare by exact keys, not HTTP status alone.

## Release checks

```sh
pnpm turbo run test typecheck --filter=@sleekstack/storage...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

For the existing database matrix, set `CONDUIT_TEST_POSTGRES_URL` only to a disposable database before running `pnpm --filter realworld exec vitest run test/postgres.test.ts`. It drops tables. Report an unavailable database as untested. Verify the chosen provider separately with a dedicated nonproduction deployment, private objects and no anonymous reads. Never point the local fixture at it. Do not switch populated environments between drivers.
