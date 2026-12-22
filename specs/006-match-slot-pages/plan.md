# Implementation Plan: URL-matched Slot Pages

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/006-match-slot-pages/spec.md` (roadmap 5.6).

## Summary

Show the selected tag next to its feed on first load, browser navigation and history traversal. Compile layout-local candidates and resolve them from the active Route. Leave article interception independent.

## Technical Context

**Language/Version**: TypeScript ^5.8.0, Effect ^4.2.1, Node 22.

**Primary Dependencies**: `@sleekstack/router`, `@sleekstack/ui`, `@sleekstack/ui-vite` (Vite 8), `@sleekstack/analyze`.

**Feature dependencies**: Requires 001 (roadmap 5.1) before implementation. Use its navigation ownership and Loading page cancellation. Coordinate modal tests with 007; neither feature needs the other’s API.

**Storage**: Derived per render. Home and tag Pages retain 60-second signed-out sharing and tag staticParams.

**Testing**: Vitest 4, realworld Fetch and jsdom integration, TypeScript and Analyzer checks.

**Target Platform**: Node HTML, Vite development and Standalone server, browser hydration and history.

**Project Type**: pnpm 11 and Turbo framework monorepo with a reference app.

**Performance Goals**: Resolve only active layout candidates. No extra navigation, duplicate popularTags load or independent pending state.

**Constraints**: A Slot cannot add a main route, mask a 404, or replace a retained feed during interception.

**Scale/Scope**: One home layout, a default, one tag pattern and the existing Your Feed Intercepting route.

## Constitution Check

### Pre-research (Phase 0): PASS

Constitution 1.0.0. I: Conduit tag sidebar and retained Your Feed. II: router owns selection; Vite owns discovery and Analyzer checks it. III: Components read Route and typed owner Loaders. IV: existing Node and SQLite path. V: public tag label only; keep guarded feed separate. Roadmap 5.6 is not conditional. Respect the dependencies above before implementation.

### Post-design (Phase 1): PASS

- I and II: Compare initial HTML, hydration, Back/Forward, empty results, supersession, reload and isolation using the suites below.
- III and architecture: Vite and Analyzer check the same file convention. Keep generated types separate from main destinations. Use existing stale declaration diagnostics. Retain `apps/realworld/test/architecture.test.ts`. No new AnalyzeCode planned. Any new code requires an ERROR_CODES entry and `apps/docs/content/docs/errors.mdx` coverage.
- IV and V: Compare two accounts and a guest before and after Session-free revalidation. Verify private, no-store, bypass of both cache operations and no private fields in public HTML or encoded Loaders. Local verification uses Node and SQLite.
- Release: these are design checks, not test results. Run [verification](quickstart.md) for all affected areas. Report failures and skipped checks. Do not mark 5.6 complete or revise the 2.6 limitation in `ROADMAP.md` before acceptance passes.

## Project Structure

### Documentation (this feature)

`specs/006-match-slot-pages/` contains [the spec](spec.md), [this plan](plan.md), [research](research.md), [data model](data-model.md), [interface contract](contracts/interface.md) and [quickstart](quickstart.md).

### Source Code (repository root)

- `packages/ui-vite/src/routes.ts`: extend scanSlots, wrapper tuples, file watching and declaration generation for ordinary Pages. `packages/analyze/src/components.ts`: compare Slot inventory and check renders under owner layouts. Keep main route checks independent.
- `packages/router/src/slots.ts`: select by routed path and scope params. `packages/router/src/history.ts`: qualify intercepted overrides and preserve the current navigation guard. Keep `apps/realworld/app.tsx` router wiring compatible.
- `apps/realworld/app/_home.tsx`: extract shared layout content, preserve the separate FeedPage. Add `apps/realworld/app/(home)/layout.tsx`, `apps/realworld/app/(home)/@sidebar/default.tsx` and `apps/realworld/app/(home)/@sidebar/tag/[tag]/page.tsx`. Move popularTags ownership from `apps/realworld/app/(home)/page.tsx` and `apps/realworld/app/(home)/tag/[tag]/page.tsx` to the layout. Keep feed Loaders under the existing Loading page.
- `packages/ui-vite/src/__tests__/routes.test.ts`: replace the old rejection case with eager/lazy parity and invalid convention cases. `packages/analyze/src/__tests__/components.test.ts`: stale inventory and requirements. `packages/router/src/__tests__/intercept.test.ts` and `packages/router/src/__tests__/navigation.test.ts`: owner isolation, precedence, cancellation and history.
- `apps/realworld/test/feed.test.ts`: direct, hydrated, empty, query, history and modal sequence. `apps/realworld/test/page-cache.test.ts`, `apps/realworld/test/i18n.test.ts` and `apps/realworld/test/build.test.ts`: isolation, Locale segment and built output.

**Structure Decision**: router owns selection; Vite owns discovery and Analyzer checks it. Keep the existing package and app boundaries. See [research](research.md) for rejected alternatives.

**Documentation at implementation**: Update `apps/docs/content/docs/routing.mdx` with realworld `<include>` samples only, the relevant tables in `README.md`, `packages/router/README.md` and `apps/realworld/README.md`, and API source comments. Regenerate API pages via `pnpm --filter docs generate:api`. Let Vite generate declarations. Update Slot vocabulary in `CONTEXT.md` and discovery notes in `packages/ui-vite/README.md`. Existing defaults and intercepts need no migration.

## Complexity Tracking

No constitutional exceptions.
