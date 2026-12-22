# Verification: 011-article-cover-images

After implementation use Node 22 (current patch), pnpm 11.1.3 and a clean local test environment. Run from the repository root with CONDUIT_TEST_POSTGRES_URL unset. Require exit code zero and check for skipped cases. See [contract](contracts/interface.md) and [model](data-model.md).

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/storage...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/articles.test.ts test/article.test.ts test/page-cache.test.ts test/postgres.test.ts test/architecture.test.ts
pnpm turbo run test typecheck build --filter=docs
```

**Postgres gate:** The suite drops tables. Use only a disposable local database named conduit_cover_test with a local postgres role. With no test URL the Postgres cases skip, which is not a pass. Run serially and require both Dialects in the report.

```sh
createdb -U postgres -h localhost conduit_cover_test
CONDUIT_TEST_POSTGRES_URL=postgres://postgres@localhost:5432/conduit_cover_test pnpm --filter realworld exec vitest run test/postgres.test.ts --no-file-parallelism
```

For interactive checks run `pnpm --filter realworld dev` and use the printed local origin. Stop with Ctrl+C. Use the automated tests for failure injection and exact counts.

1. Exercise every scenario in the same parameterized suite on SQLite and Postgres. Use author A, member B and a signed-out reader. Read, edit and publish a pre-Migration text article and a new text article. Expect no cover markup. From US1, warm article, Home and affected tag paths across Locale segments before writes. Add a PNG, reload, edit text, rename, replace and remove it. Check old and new paths immediately after acknowledgment, before forcing a refresh. Repeat as both accounts and signed out before and after anonymous revalidation. Compare each first fresh Page and REST answer with the chosen cover or absent coverUrl.
2. Save new, replacement and removal drafts. Reopen as A. Only the editor restores pending intent. Compare public HTML, Loader data and API for all three visitors before and after anonymous revalidation and after publish. Check private, no-store for Sessions. Request previews, width URLs and direct Storage aliases as B and anonymous. Expect no private bytes. Direct unauthorized mutations must fail.
   - When 022 is available, generate anonymous static exports before and after revalidation for each pending choice on both Dialects. Check emitted HTML, Loader data, metadata and assets for zero private choices, keys, preview URLs or draft image bytes. Verify the public article retains its live choice. If 022 is unavailable, record this check as not applicable, not passed. Do not block 011.
3. Generate an Image size. Supersede a draft twice, discard, fail publication, upload disguised text, then delete an article with a pending replacement. Check original and sized keys after each transition. Only valid references survive. Confirm retired URLs give 404 and B retains an unrelated image. Race an old editor save against rename and delete. Expect no resurrection.
