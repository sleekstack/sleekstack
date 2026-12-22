# Validate feature 049

```sh
pnpm turbo run test typecheck --filter=sleekstack --filter=@sleekstack/start...
pnpm turbo run test typecheck --filter=realworld && pnpm --filter realworld check
pnpm turbo run test typecheck build --filter=docs
```

## Verification record

- 2026-12-21, Node 22.20.0, pnpm 11.1.3. CLI, start and dependents: 18 Turbo tasks passed. Conduit: 626 passed, 5 optional cases skipped, no failures; `sleekstack check` passed. Docs: test, typecheck and build with the link check passed.
- `db:load` on Postgres (the identity `setval`) has no test: `cli.test.ts` runs on its own SQLite file. The first shell test fed every line at once, and the REPL evaluated the later lines before the first `await` finished; the test now types one line and waits for its answer, as a person would.
