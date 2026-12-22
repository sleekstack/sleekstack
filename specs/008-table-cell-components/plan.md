# Implementation Plan: Table header and cell Components

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/008-table-cell-components/spec.md` (roadmap 5.8).

## Summary

Keep native cells directly under rows. Put the Title sort button and article link in Components inside those cells. Demonstrate mixed function and Component rendering without a new table API.

## Technical Context

**Language/Version**: TypeScript ^5.8.0, Effect ^4.2.1, Node 22.

**Primary Dependencies**: `@sleekstack/table`, `@tanstack/table-core` 9.3.1-compatible, `@sleekstack/ui` and router Link.

**Feature dependencies**: None. Title links keep the existing article Loader list. 007 must not count link preparation; no counting logic belongs in the table.

**Storage**: Existing Settings Loader, article data and in-memory table state. No storage change.

**Testing**: Vitest 4, realworld Fetch and jsdom integration, TypeScript and Analyzer checks.

**Target Platform**: Node-rendered Settings and hydrated browser.

**Project Type**: pnpm 11 and Turbo framework monorepo with a reference app.

**Performance Goals**: Reuse one TanStack Table and existing row models. No extra host directly under a row or fetch on hydration.

**Constraints**: Keep function renderers, sort semantics, visible selection and partial delete behavior.

**Scale/Scope**: My articles, three sortable columns, one selection column and two Title Components.

## Constitution Check

### Pre-research (Phase 0): PASS

Constitution 1.0.0. I: Conduit My articles in Settings. II: table package binds TanStack; app owns cell markup. III: JSX Components and existing typed delete action. IV: no new service. V: Settings remains guarded and delete stays server-authorized. Roadmap 5.8 is not conditional. Respect the dependencies above before implementation.

### Post-design (Phase 1): PASS

- I and II: Package comparison and realworld assertions cover native markup before parsing, hydration, six sorts and failed selection retention.
- III and architecture: No new import edge, file convention, API or renderer detection. Keep store subscription and existing Schema decoding. Retain `apps/realworld/test/architecture.test.ts`. No new AnalyzeCode planned. Any new code requires an ERROR_CODES entry and `apps/docs/content/docs/errors.mdx` coverage.
- IV and V: Settings remains private. No sharing or revalidation change; test login guard and refusal without removing the wrong article. Local verification uses Node and SQLite.
- Release: these are design checks, not test results. Run [verification](quickstart.md) for all affected areas. Report failures and skipped checks. Do not mark 5.8 complete or revise the 3.3 limitation in `ROADMAP.md` before acceptance passes.

## Project Structure

### Documentation (this feature)

`specs/008-table-cell-components/` contains [the spec](spec.md), [this plan](plan.md), [research](research.md), [data model](data-model.md), [interface contract](contracts/interface.md) and [quickstart](quickstart.md).

### Source Code (repository root)

- `packages/table/src/table.ts` and `packages/table/src/index.ts` remain the unchanged binding and export. `packages/table/src/__tests__/table.test.tsx`: add mixed and function-only tables, raw markup, DOM adoption and equivalent state sequences.
- `apps/realworld/app/(guarded)/settings/_my-articles.tsx`: keep native cell creation in the row helpers, move Title content into local Components and retain function paths for Published and Favorites. Preserve slug keys and Effect.partition deletion. `apps/realworld/app/(guarded)/settings/page.tsx` remains the data entry point.
- `apps/realworld/test/article.test.ts`: direct response, hydration identity, links, sort directions, filtered selection, duplicate titles, empty state and refused deletes. `apps/realworld/test/auth.test.ts`: signed-out guard regression.

**Structure Decision**: table package binds TanStack; app owns cell markup. Keep the existing package and app boundaries. See [research](research.md) for rejected alternatives.

**Documentation at implementation**: Update `apps/docs/content/docs/table.mdx` with realworld `<include>` samples only, the relevant tables in `README.md`, `packages/table/README.md` and `apps/realworld/README.md`, and API source comments. Regenerate API pages via `pnpm --filter docs generate:api`. Let Vite generate declarations. No migration. Correct the existing restriction on Components to refer to direct row children only.

## Complexity Tracking

No constitutional exceptions.
