# Validate feature 041

Run this guide after implementation. Use Node 22.20 or newer in the Node 22 line, pnpm 11.1.3, and a disposable Postgres service for the Postgres cases. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm turbo run build --filter=realworld^...
```

## 1. Check the operations

```sh
: "${TEST_POSTGRES_URL:?Set a disposable Postgres test URL}"
pnpm --filter @sleekstack/model exec vitest run
```

Both the `:memory:` and the Postgres cases must run; a skipped case does not count.

- Each comparison on text, integer, datetime and `nocase` text, alone and combined on one field. `null` with equality and `ne`. `in: []` and `notIn: []`. A JSON field filtered by a value shaped like `{ in: [...] }` matches that value.
- `in` with 40,000 values on SQLite and 70,000 on Postgres returns every matching row from `filter` and the right `count`. The same list with `orderBy` or `notIn` dies before SQL.
- Ordering by a non-unique field returns rows with equal values in primary-key order, in both directions, and two offset pages over them neither repeat nor skip a row. A read with no options sends the same SQL as before.
- `create` with ignore answers `undefined` on a primary-key and on a unique-field conflict. `upsert` on a composite key, on a unique field, and with a wrong target (defect). `createMany` with 0 rows, with more rows than one chunk, and with a failing row in the last chunk (no rows remain, inside and outside a caller's transaction). `increment` by 1 and by -1, and with an empty `where` (defect).
- Type tests: unknown fields, `lt` on JSON, ordering by JSON, `increment` on a text field and on a foreign key fail to compile.

## 2. Check Conduit

```sh
: "${CONDUIT_TEST_POSTGRES_URL:?}" "${CONDUIT_ARTICLE_TEST_POSTGRES_URL:?}"
pnpm --filter realworld exec vitest run test/postgres.test.ts test/articles.test.ts test/article.test.ts test/views.test.ts
```

- Two concurrent favorites, follows and cover retirements on Postgres leave one row each and fail no request. The second follow sends no notification.
- 100 concurrent view increments of one article add exactly 100, on both Dialects.
- Publish with 0, 1 and 1,200 tags, 600 of them already stored. Every tag is stored once and linked. Update the article's tags to a smaller set and check the removed links are gone.
- Autosave one Saved draft many times; one row holds the last values.
- `rg -n "onConflict|'\\+'" apps/realworld/modules` finds nothing, and no batch size remains in `articles.ts`.

## Release gates

```sh
pnpm turbo run test typecheck --filter=@sleekstack/model...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

Report every skipped check. Mark Roadmap 12.4 done only after these pass.

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17. Baseline before the change: the Model suite passed 57 tests on both Dialects.
- Model: `pnpm turbo run test typecheck --filter=@sleekstack/model...` passed 22 tasks. The Model suite passed 69 tests with no skips, including the 40,000- and 70,000-value `in` lists, chunked `createMany` past one statement, and 100 concurrent increments on both Dialects. The existing Postgres Model tests now put `public` after their own schema on the search path, so a `citext` extension created by an earlier file is still found.
- Conduit: the full suite with `--maxWorkers=2` passed 610 tests with 5 optional realtime broker cases skipped; one build test (`restarts the built Worker`) timed out under load and passed alone. The new Postgres-file cases (concurrent favorites, follows, cover retirements, 100 views, autosaves, and 0, 1 and 1,200 tags) pass on both Dialects. Their first version counted follow notifications after `runPending`, which raced the in-process listener; the case now records `UserFollowed` with a listener instead. Conduit type checking and `sleekstack check` passed.
- Docs: test (95), typecheck and build with the link check passed when run one after another; run together, the test task raced the build's API regeneration, as recorded for 038.
- SC-001: no `onConflict` remains in `apps/realworld/modules`. `UserRepository.updateSettings` and `resetPassword` keep `sessionEpoch + 1` in the statement that also sets the password, as the amended SC-001 allows; `revokeSessions` uses `increment`.
