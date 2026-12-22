# AGENTS.md

Rules for agents working in this repo. Anything you can read from `package.json`, `turbo.json` or the code is not repeated here.

## Sources of truth

- `apps/realworld` is the reference app. A feature exists to serve it; the docs show only how it does things.
- Vocabulary: `CONTEXT.md`. Use its terms; never the names under `_Avoid_`.

## Commands

pnpm + turbo monorepo. Root: `pnpm test`, `pnpm typecheck`, `pnpm build`.
Scope to one package with `pnpm turbo run <task> --filter=<name>`. Packages resolve each other from `dist`, so `^build` runs first.

## Verify this change

| You changed                   | Run                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| analyzer (`packages/analyze`) | `pnpm turbo run test typecheck --filter=@sleekstack/analyze --filter=sleekstack`           |
| CLI (`packages/cli`)          | `pnpm turbo run test typecheck --filter=sleekstack`                                        |
| any other package             | `pnpm turbo run test typecheck --filter=@sleekstack/<name>...`                             |
| realworld (`apps/realworld`)  | `pnpm turbo run test typecheck --filter=realworld` and `pnpm --filter realworld check`     |
| docs (`apps/docs`)            | `pnpm turbo run test typecheck build --filter=docs`                                        |

## Rules

- Before building or replacing a feature with a TanStack counterpart, apply the **Wrap TanStack** rule in [ROADMAP.md](ROADMAP.md#rules-every-item-follows).

- Docs guides hold no code fences: every sample is an `<include>` of a realworld file (`apps/docs/test/guides.test.ts`).
- Do not hand-edit generated files: `apps/docs/content/docs/api/` (`generate:api`), `routes.gen.d.ts` and `server.gen.d.ts` (Vite writes them).
- Analyzer diagnostics use the closed `AnalyzeCode` union; a new code needs its `ERROR_CODES` entry and a section on the docs errors page.
- A breaking change (an app must change something) adds a section to `apps/docs/content/docs/upgrading.mdx`.
- A change to a published package (`packages/*`) adds a changeset (`pnpm changeset`); every package shares one version.
- Relative imports in `packages/*/src` end in `.js`, so the built packages load in plain Node (`pnpm check:packages`).
