# Validate feature 040

```sh
pnpm turbo run test typecheck --filter=@sleekstack/model... --filter=@sleekstack/db...
pnpm turbo run test typecheck --filter=sleekstack
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm --filter realworld exec sleekstack make:migration --check
pnpm turbo run test typecheck build --filter=docs
```

- Model: text ↔ datetime DDL, renames with indexes, reversed plans, DDL run on both Dialects.
- Db: status and rollback on both Dialects; `SLEEK_DB_MIGRATE=false`.
- CLI: `--check` on matching and changed Models, `--rename`, generated `down`.
- Conduit (`test/article-dates-migration.test.ts`, both Dialects): populated `0009` → `0010` keeps REST dates; an invalid date fails; `down` restores text.

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17.
- Model, Db and CLI: `pnpm turbo run test typecheck --filter=@sleekstack/model... --filter=@sleekstack/db... --filter=sleekstack` passed 24 tasks. New cases: text ↔ datetime DDL run on SQLite (including a value that is no date), named renames with their indexes and foreign keys, status and rollback with `SLEEK_DB_MIGRATE=false` on both Dialects, `downsFrom`, and `make:migration --check`, `--rename` and the generated `down`. The Model's Postgres operation tests now run in a schema of their own, since the Db package's Postgres test drops every table of the shared database.
- Conduit: the full suite with `--maxWorkers=2` passed 619 tests with 5 optional realtime broker cases skipped. `article-dates-migration.test.ts` upgrades a populated `0009` database with identical REST dates, filters by a published day, rolls back to text with the same strings, and stops on a stored date that is no datetime, on both Dialects. `cli.test.ts` runs `db:status`, `db:rollback` (refused for `0009`, which has no `down`) and `db:migrate`. Fixtures that stored `'c'`, `''` or a bare day as an article date now store datetimes. The first run found that a Vite glob with `import: 'down'` fails the production build for files without one; `downsFrom` now takes whole modules.
- `sleekstack check` and `make:migration --check` passed for Conduit; CI runs the latter.
- Docs: test (95), typecheck and build with the link check passed, run one after another.
