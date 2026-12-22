# Implementation Plan: Streamed Metadata and missing articles

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [002](spec.md)

**Input**: `specs/002-streamed-metadata/spec.md`, ROADMAP.md 5.2 (2.2)

## Summary

Stream the Conduit article through its own Loading page. Publish validated Head changes with the content swap before hydration. Return 404 for known absence. After commitment keep 200 and replace the routed tree with the missing Page.

## Technical Context

- **Language/Version**: TypeScript ^5.8, Effect ^4.2.1 and JSX.
- **Primary Dependencies**: `@sleekstack/ui` renderer, `@sleekstack/router`, existing `@sleekstack/start/node` document wrapper, Web Streams and DOM. No new dependency.
- **Storage**: Request-local marks, boundary fibers and Transfer. No persisted format change.
- **Testing**: Vitest 4, jsdom 29, gated Loaders, stream reader, CSP hash and Standalone server tests.
- **Target Platform**: Node and browser with swap script enabled and hydration initially paused.
- **Project Type**: Streaming renderer, router and reference app.
- **Performance Goals**: Shell precedes the two-second lookup. No second article fetch or hydration wait. Zero duplicate Metadata entries.
- **Constraints**: HTTP status freezes at commitment. Preserve escaping, fixed CSP script, nested ordering, redirect and cancellation semantics.
- **Scale/Scope**: Four Metadata groups, two missing timings, ordinary failure and abandoned document. No Shared page redesign.

**Dependencies**: None. 003 consumes the unexpected post-shell failure path, not vice versa. Coordinate the hydration entry in `history.ts` and guide with 001. No browser navigation change required for delivery.

## Constitution Check

### Before Phase 0: pass

I. Conduit article identity and missing results are observable before hydration. II. UI owns serialization and adoption. Router owns typed control and HTTP decisions. TanStack has no equivalent ownership of this renderer. III. Reuse typed Loaders, Metadata and `notFound`. No new decoded inputs. IV. Node and SQLite remain sufficient. V. Limit all streamed state to the request and its live document.

### After Phase 1: pass for design

I. Article and server tests below cover both outcomes. II. Existing `loading.tsx` discovery and UI/router imports suffice. No new convention, Analyzer diagnostic or import boundary. III. Match `controlOf`, never message text. Keep the Error page for non-control failures. IV. No driver change. V. Drop abandoned article state, escape data and test CSP. Article remains unshared. Session bypass, private headers and signed-out revalidation stay unchanged. No conditional start gate. Tests remain to run.

## Project Structure

### Documentation (this feature)

`specs/002-streamed-metadata/`: [plan](plan.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md), [verification](quickstart.md).

### Source Code (repository root)

- **FR-001/002:** Use `apps/realworld/app/article/[slug]/stream/loading.tsx` for the streamed variant. Keep the parent Page blocking so initial Metadata and no-script comments remain available. Reuse `apps/realworld/app/article/[slug]/_metadata.ts` and `apps/realworld/modules/shared/loaders.ts`. Use `packages/ui/src/string.ts` and `packages/ui/src/head.ts` for normalized winners. In `packages/ui/src/stream.ts` track ownership through fallback replacement, emit inert deltas and update the hash. Verify with `packages/ui/src/__tests__/stream.test.ts` and `packages/ui/src/__tests__/head.test.ts`.
- **FR-003/006:** Align inline swaps and leftover processing in `packages/ui/src/hydrate.ts`. Process terminal markers before Page selection in `packages/router/src/history.ts`. Test repeated updates, stale roots and adoption in `packages/ui/src/__tests__/hydrate.test.ts` and `packages/router/src/__tests__/navigation.test.ts`.
- **FR-004/005/006:** In `packages/router/src/server.ts` classify router control before commitment and provide the late missing render to `packages/ui/src/stream.ts`. Use `apps/realworld/app/not-found.tsx` as the whole routed result. Preserve the existing failure sink. Test in `packages/router/src/__tests__/stream.test.ts`, `apps/realworld/test/server.test.ts`, `apps/realworld/test/article.test.ts` and `apps/realworld/test/build.test.ts`. Keep blocking Metadata and 404 controls, then exercise the actual deferred route. Check `apps/realworld/server.ts` CSP against emitted bytes.

**Structure Decision**: Extend the existing swap, not the HTTP header or a second client renderer. Update `apps/docs/content/docs/routing.mdx` with realworld `<include>` samples only, `README.md` tables and `CONTEXT.md`. Regenerate API via `pnpm --filter docs generate:api`. No hand edits to generated files. Document the changed hash for pinned CSPs in `apps/docs/content/docs/upgrading.mdx`. Close 5.2 and amend 2.2 only after [verification](quickstart.md).

## Complexity Tracking

No constitutional exceptions.
