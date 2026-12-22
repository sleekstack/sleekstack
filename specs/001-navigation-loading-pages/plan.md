# Implementation Plan: Loading pages during browser navigation

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [001](spec.md)

**Input**: `specs/001-navigation-loading-pages/spec.md`, ROADMAP.md 5.1 (2.1)

## Summary

Keep the shared Conduit header mounted while Home or a tag loads. Generate a destination wrapper chain and let the current router visit switch only its waiting child. Commit results, history and recovery by visit identity, not URL.

## Technical Context

- **Language/Version**: TypeScript ^5.8, Effect ^4.2.1, SleekStack JSX.
- **Primary Dependencies**: `@sleekstack/router`, `@sleekstack/ui`, `@sleekstack/ui-vite` and Vite 8. No new library.
- **Storage**: Browser history, transient Loader map and existing AtomStore. No persisted data change.
- **Testing**: Vitest 4, jsdom 29, controlled Effect completion, generated route fixtures and Conduit tests.
- **Target Platform**: Browser after initial mount or hydration. Node and SQLite for reference tests.
- **Project Type**: Framework router, route generator and reference app.
- **Performance Goals**: Pending visible during each two-second test wait. No artificial wait for ready data, no duplicate primary load, zero stale commits.
- **Constraints**: Preserve prefetch, scroll, rewrites, Locale segments, Slot behavior and server rendering. Keep access checks independent.
- **Scale/Scope**: Four delayed entry cases, two feeds, three interruption sequences and one retry per failed visit.

**Dependencies**: None. 002 may add an article Loading page. Select by destination only. Coordinate edits in `history.ts` and the routing guide. Do not depend on 003 for recovery or 004 for browser authorization.

## Constitution Check

### Before Phase 0: pass

I. Conduit needs feedback and recovery on Home and tag visits. II. The router owns visits and Vite already discovers wrappers. Keep the existing router under the Wrap TanStack rule. III. Use typed Loader Effects, Retry and router control. No RPC or Controller input change. IV. Local defaults remain. V. Do not show a protected child while access is pending. No sharing change.

### After Phase 1: pass for design

I. Feed and auth tests below cover success, failure and access. II. Optional generated metadata stays on the existing Vite/router boundary. No new convention, Analyzer code or import boundary. III. Preserve failure Causes, required Layer inference and redirect semantics. IV. No service added. V. Visit isolation prevents abandoned reads from publishing. Session cache and revalidation rules remain unchanged. No roadmap condition or exception outstanding. Execution evidence is still required.

## Project Structure

### Documentation (this feature)

`specs/001-navigation-loading-pages/`: [plan](plan.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md), [verification](quickstart.md).

### Source Code (repository root)

- **FR-001/002:** `packages/ui-vite/src/routes.ts` emits compatible wrapper descriptors for eager and lazy Pages. `packages/router/src/resolve.ts` reports matched code and exposes destination layout dependencies. `packages/router/src/history.ts` installs a reactive child at the shared layout seam on mount and hydration, using existing UI primitives. Keep the stable prefix and replace only its suffix. Test nested selection and header identity in `packages/ui-vite/src/__tests__/routes.test.ts` and `packages/router/src/__tests__/navigation.test.ts`.
- **FR-003:** Use `packages/router/src/boundary.ts` and add `apps/realworld/app/(home)/error.tsx`. In `apps/realworld/app/(home)/page.tsx` and `apps/realworld/app/(home)/tag/[tag]/page.tsx` replay the primary first-page failure inside the Error page scope on browser navigation only. Keep `apps/realworld/app/_feed.tsx` pagination and `apps/realworld/app/_home.tsx` optional tags local. Verify `packages/router/src/__tests__/boundary.test.ts` and `apps/realworld/test/feed.test.ts`.
- **FR-004/005:** In `packages/router/src/history.ts` reserve pending history once and guard every publish. In `packages/router/src/loader.ts` separate visit-owned reads from unread prefetch. Cover late success and failure before and after the winner, Back, Forward, A/B/A and disposal in `packages/router/src/__tests__/loader.test.ts`, `packages/router/src/__tests__/navigation.test.ts`, `packages/router/src/__tests__/intercept.test.ts` and `apps/realworld/test/auth.test.ts`.

**Structure Decision**: Use the existing generator and router, not an app loading flag. Keep `apps/realworld/app/(home)/loading.tsx` as the real use. Update `apps/docs/content/docs/routing.mdx` with realworld `<include>` samples only, `README.md` tables and `CONTEXT.md` Loading page wording. Regenerate API via `pnpm --filter docs generate:api`; never edit generated declarations. No required app migration. Close 5.1 and amend 2.1 only after all [checks](quickstart.md) pass.

## Complexity Tracking

No constitutional exceptions.
