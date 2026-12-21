# Validate feature 046

```sh
pnpm turbo run test typecheck --filter=@sleekstack/record... --filter=@sleekstack/model...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17. Record, Model and dependents: 22 Turbo tasks passed (Record 56, Model 79 with `relate` on both Dialects). Conduit: 628 passed, 5 optional cases skipped, no failures; `sleekstack check` and `make:migration --check` passed. Docs: test, typecheck and build with the link check passed.
- `TagRepository` and `ArticleTagRepository` (041) stay as Repositories of their tables; `Articles` no longer uses them, and the Postgres tests count with them.
