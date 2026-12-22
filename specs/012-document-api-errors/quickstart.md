# Verification: 012-document-api-errors

After implementation use Node 22 (current patch), pnpm 11.1.3 and a clean local test environment. Run from the repository root with CONDUIT_TEST_POSTGRES_URL unset. Require exit code zero and check for skipped cases. See [contract](contracts/interface.md) and [model](data-model.md).

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/analyze --filter=sleekstack
pnpm turbo run test typecheck --filter=@sleekstack/ui-vite...
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/rest.test.ts test/server.test.ts test/build.test.ts
pnpm turbo run test typecheck build --filter=docs
```

For interactive checks run `pnpm --filter realworld dev` and use the printed local origin. Stop with Ctrl+C. Use the automated tests for failure injection and exact counts.

1. Create an article and a second member in the Test app. Compare /api/openapi.json with /api/docs with script disabled. Locate all three methods under /api/articles/{slug}. Verify viewer read, slug-changing update and deletion descriptions and resolve all references.
2. Compare actual JSON with both descriptions: GET existing 200 with matching article.slug; absent GET 404 errors.article containing not found; owner PUT with body {"article":{"title":""}} gives 422 errors.title. Repeat valid PUT without authorization and with another member token for 401 and 403. Verify no mutation and no 401 or 403 declared on GET. In addition to these five SC-002 cases, send a valid authenticated PUT to an absent slug. Require 404 with `errors.article` containing `not found`, matching PUT in both references, and no article created.
   - Give a reader only `/api/docs` with scripts disabled. Ask what to do for a missing article and an invalid title. Require both answers: stop the lookup and correct `title`. Record each answer separately.
3. In an isolated Controller fixture change GET JSDoc only, regenerate, then remove it. Check both references and unchanged neighbors. Test named and class methods, multiline text, markup escaping and omitted tags. Declare two shapes at one status, verify both under one entry, remove one and verify only that shape disappears. Remove the last declaration. The selected method retains success only, with no generic default. Compare unselected JSON and HTML responses with their baseline, including legacy defaults. Repeat with the selector omitted and verify legacy responses throughout. Compare dev output with the Standalone server.
