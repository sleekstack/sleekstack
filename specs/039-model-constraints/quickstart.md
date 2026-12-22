# Validate feature 039

Use Node 22.20+, pnpm 11.1.3 and a disposable Postgres for the Postgres cases.

```sh
pnpm turbo run build --filter=realworld^...
pnpm turbo run test typecheck --filter=@sleekstack/model...
pnpm turbo run test typecheck --filter=sleekstack
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

- Model: snapshots with and without constraints, DDL for a new table and for added, removed and changed indexes, by-hand checks and indexed-column drops, the DDL run on both Dialects, and an upsert on a unique index.
- Conduit (`test/models.test.ts`, both Dialects): the migrated database lists `articles_feed`, `articles_author` and the six foreign key indexes; a self-follow insert fails; `models.json` matches the Models.
- Conduit (`test/model-constraints-migration.test.ts`, both Dialects): a database at `0008` with rows keeps them through `0009`.

Report every skipped check. Mark Roadmap 12.2 done only after these pass.

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17. Baseline: the Model suite passed 69 tests after feature 041.
- Model and CLI: `pnpm turbo run test typecheck --filter=@sleekstack/model... --filter=sleekstack` passed 24 tasks; the Model suite passed 73 tests with no skips, including the constraint DDL run on SQLite and, through `repository-operations.test.ts`, on Postgres, and a unique-index upsert on both.
- Conduit: the full suite with `--maxWorkers=2` passed 614 tests with 5 optional realtime broker cases skipped. Its one failure, `db.test.ts`, listed the applied Migrations up to `0008`; it now expects `0009`. The new `models.test.ts` index and check case and `model-constraints-migration.test.ts` (populated `0008` to `0009`) pass on both Dialects. `model-fields-migration.test.ts` now counts every Migration instead of eight. Conduit type checking and `sleekstack check` passed.
- Docs: test (95), typecheck and build with the link check passed, run one after another.
