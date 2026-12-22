# Validate feature 043

```sh
pnpm turbo run test typecheck --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17.
- Start and its dependents: 16 Turbo tasks passed, including the new Action Set case (default page, `offset`, `limit` clamped to `max`, blank `limit`, and `query.limit` / `query.offset` decode failures).
- Conduit: 618 passed with 5 optional cases skipped; `font-layout.test.ts` timed out in a browser under load, as in the 042 run, and passed alone. `sleekstack check` passed.
- Docs: test (95), typecheck and build with the link check passed.
