# Validate feature 042

```sh
pnpm turbo run test typecheck --filter=@sleekstack/model...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

Package: each relation kind, `with`, no rows, missing related row, types, on both Dialects. Conduit: `article-relations.test.ts` constant statements; the whole suite unchanged otherwise.

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3, SQLite and a disposable Postgres 17.
- Model: 77 tests on both Dialects, including `one`, `many` and `through` with `with` and `load`, three statements for three users with two relations, none for no rows, own-query rows, and a type error for an undeclared relation.
- Design change during implementation: relations were first declared on the Model, but a Model and its join table name each other, which TypeScript refuses in a class's own base expression. They moved to the Repository's options, where the targets are functions and no class names itself; the spec's `relations` on `Model` became `relations` on `Repository`.
- Conduit: the full suite with `--maxWorkers=2`; `article-relations.test.ts` now sees four statements for every non-empty page (two for an empty one) on both Dialects, and the article list has no Dialect-specific tag aggregate. The first run found the architecture rule that services import `@sleekstack/model/server`, not `@sleekstack/model`, so `one`, `many` and `through` live in `@sleekstack/model/server`.
- Docs: test, typecheck and build with the link check, run one after another.
- Full Conduit run: 617 passed, 5 optional cases skipped. Two failures under load passed on rerun: `font-layout.test.ts` (a browser navigation timeout) and the Postgres case `creates and reads a tagged article…`, which counted three unread notifications instead of two once; the Postgres file passed four runs in a row alone. That case's count depends on in-process listener timing, as the 041 record notes for follow notifications.
