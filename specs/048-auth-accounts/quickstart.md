# Validate feature 048

```sh
pnpm turbo run test typecheck --filter=@sleekstack/auth...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17.
- Auth and dependents: 19 Turbo tasks passed (13 auth tests: both hash formats, costs, malformed hashes, rules, grants).
- Conduit: the first full run found that `access` in the identity domain pulled `@sleekstack/auth` (and `node:crypto`) into the browser build; it moved to `modules/identity/services/access.ts`. Then 625 passed, 5 optional cases skipped, no failures. Migration counts in `db.test.ts`, `cli.test.ts` and `article-dates-migration.test.ts` now include `0011_account_roles`. `sleekstack check` and `make:migration --check` passed.
- Docs: test, typecheck and build with the link check passed.
