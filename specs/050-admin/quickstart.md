# Validate feature 050

```sh
pnpm turbo run test typecheck --filter=@sleekstack/admin... --filter=@sleekstack/model... --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17. Admin, Model, Start and dependents: 25 Turbo tasks passed (the admin test, `contains` on both Dialects, and `NotFoundPage` answering as the not-found page).
- Conduit: the first run found the architecture rule that a Controller outside `/api/` imports only `modules/shared/services/`; the admin's configuration moved there, and `@sleekstack/admin` joined the server packages. Then 629 passed, 5 optional cases skipped, no failures; `sleekstack check` passed.
- Docs: test (97, with the new API entry), typecheck and build with the link check passed.
- Admin edits go through the Repository's `update`, past `Articles`: editing an article's title keeps its slug and does not refresh shared pages until they revalidate. The guide says so.
