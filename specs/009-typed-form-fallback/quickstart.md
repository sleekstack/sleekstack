# Verification: 009-typed-form-fallback

After implementation use Node 22 (current patch), pnpm 11.1.3 and a clean local test environment. Run from the repository root with CONDUIT_TEST_POSTGRES_URL unset. Require exit code zero and check for skipped cases. See [contract](contracts/interface.md) and [model](data-model.md).

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/no-script.test.ts test/identity.test.ts test/page-cache.test.ts
pnpm turbo run test typecheck build --filter=docs
```

For interactive checks run `pnpm --filter realworld dev` and use the printed local origin. Stop with Ctrl+C. Use the automated tests for failure injection and exact counts.

1. In two separate browser profiles disable JavaScript. Register an account in A. Start three independent runs with B signed out and fresh fixtures: both taken fields, only the username taken, or fresh details with a blank password. Use a distinct test password. Inspect the 303 and first HTML each time. Expect exactly two, one and one associated errors respectively, no account write, blank password and no raw or URL-encoded entries in addresses. In each run correct the form once. Require one new account, a signed-in redirect to Home and no previous feedback.
2. Repeat the failures separately. Before retrying, open each return URL in an independent signed-out cookie jar and reload in B. Expect no old feedback. Repeat with forged labels and an external _next. Check private, no-store and no shared entry. Exhaust registration attempts for one email: only a form refusal. After reset retry with available username 007. Expect Home, one account, exact spelling and no prior errors.
3. Package checks must deliver 12 and true/false for checked/absent with text 007. Assert zero calls for 12x, blank, missing, repeated count and maybe. Check nested paths and both orders of conflicting names. Run login, comment and follow without script and a fresh registration with script. Count one successful action each.
