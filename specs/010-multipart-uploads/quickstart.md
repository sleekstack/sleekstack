# Verification: 010-multipart-uploads

After implementation use Node 22 (current patch), pnpm 11.1.3 and a clean local test environment. Run from the repository root with CONDUIT_TEST_POSTGRES_URL unset. Require exit code zero and check for skipped cases. See [contract](contracts/interface.md) and [model](data-model.md).

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/storage...
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/no-script.test.ts test/identity.test.ts test/server.test.ts test/architecture.test.ts
pnpm turbo run test typecheck build --filter=docs
```

For interactive checks run `pnpm --filter realworld dev` and use the printed local origin. Stop with Ctrl+C. Use the automated tests for failure injection and exact counts.

1. Start each browser case with a signed-in member and known picture. Submit a changed bio and one small PNG, JPEG, GIF or WebP at /settings. Repeat with script disabled. Reload the profile after each of eight saves. Expect one update, correct bytes and bio. Repeat both modes without selecting a file and verify retention.
2. Drive both Settings transports and /uploads with identical byte fixtures. Accept 1,048,576 bytes plus normal fields. Reject disguised text, an extra byte, duplicates, named empty files, malformed framing and raw total 1,114,113 including text. Test split chunks without Content-Length. Assert early cancellation, typed reason and image feedback. Only Settings changes the profile.
3. Abort midstream and force a Db failure after put. Compare Storage keys, profile and Session before and after. Expect no orphan or loss. Replace linked and foreign URLs without deleting their files. Check signed-out, cross-site and forged member writes change nothing.
4. With the Test app clock fixed, alternate ten attempts including a bad type across the three paths for A. Expect retry guidance on 11, B still admitted and A admitted after advancing one hour.
5. Use distinct test values and filenames with spaces and punctuation. For native success, image, size, access and quota cases inspect each Location and final address. Require a fixed local success URL or a fixed failure path with only an opaque attempt id. Check raw, percent-encoded and form-encoded values are absent. Cross-site writes return 403 without redirect.
6. In US1 run `pnpm turbo run test --filter=docs` after replacing the helper include and removing the helper. Require the guide tests to pass before the checkpoint.
