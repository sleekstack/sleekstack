# Implementation Plan: Complete development Error overlay reports

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [003](spec.md)

**Input**: `specs/003-improve-error-overlay/spec.md`, ROADMAP.md 5.3 (2.16)

## Summary

Map browser failures to original Conduit sources. Replace the first-only check report with a complete revisioned snapshot. Deliver unexpected stream failures only to the development document that encountered them.

## Technical Context

- **Language/Version**: TypeScript ^5.8, Effect ^4.2.1 and Vite 8 client JavaScript.
- **Primary Dependencies**: `@sleekstack/ui-vite`, Vite client module graph, custom WebSocket events and ErrorOverlay, Node `SourceMap`, existing CLI and `@sleekstack/start` dev hook.
- **Storage**: In-memory snapshot per dev server and transient reports per document. No persistent diagnostics.
- **Testing**: Vitest 4, Vite transform and socket fixtures, jsdom 29 and Standalone server integration.
- **Target Platform**: Local Node dev server and browser. Production is a negative test target.
- **Project Type**: Tooling integration with a server reporting boundary.
- **Performance Goals**: Keep one CLI child and existing debounce. Show the latest completed check without a reload. No production reporting code in delivered pages.
- **Constraints**: No new check rules, app fault switches, arbitrary source reads or changes to public recovery.
- **Scale/Scope**: Two mapped browser cases, one unmapped case, two clients, three check states and three production outcomes.

**Dependencies**: Browser mapping and snapshots can start now. **Hold FR-004 and late FR-005 verification until 002 (5.2) supplies tested post-shell classification.** No dependency on 001: inject an unexpected defect, not a handled list failure. Keep 004 redirects silent.

## Constitution Check

### Before Phase 0: pass with stream gate

I. Favorite, Settings, editor and Global Feed demonstrate the need. II. `ui-vite` owns dev reporting. Keep Vite rather than a second overlay framework or TanStack data cache. III. Observe typed causes without changing application Effects or RPC decoding. IV. No external service. V. Dev-only delivery is mandatory. The roadmap condition applies only to stream work.

### After Phase 1: pass for independent design, stream gate retained

I. Package and realworld tests below verify editor targets, replay and production absence. II. Keep the existing dev-only symbol boundary; no production import of Vite from `start`. No new convention or Analyzer code. III. Validate event shapes and locations, exclude expected control and cancellation. IV. Node supplies source maps. V. No diagnostic storage in Shared HTML or Loader data. Session pages remain private, no-store. Revalidation stays signed out. Require the isolation matrix below. Do not start the dependent work on the strength of the 002 plan alone.

## Project Structure

### Documentation (this feature)

`specs/003-improve-error-overlay/`: [plan](plan.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md), [verification](quickstart.md).

### Source Code (repository root)

- **FR-001:** Extend `packages/ui-vite/src/dev-overlay.ts` to map client frames and preserve unmapped messages. Use `apps/realworld/modules/articles/presentation/preview.tsx` as the transformed Favorite source. Test editor coordinates, stale transforms and invalid URLs in `packages/ui-vite/src/__tests__/dev-overlay.test.ts`.
- **FR-002/003:** Keep dev injection in `packages/ui-vite/src/server-services.ts`. Version complete results, deduplicate findings, replay on readiness and clean up listeners. Test in `packages/ui-vite/src/__tests__/server-services.test.ts` and new `apps/realworld/test/dev-overlay.test.ts` with isolated changes to `apps/realworld/app/(guarded)/settings/page.tsx` and `apps/realworld/app/(guarded)/editor/page.tsx`. Cover 2/1/0, reconnect, out-of-order results and retained runtime reports.
- **FR-004/005 after 002:** Use the failure sink in `packages/start/src/start.ts` and existing dev hook to collect causes per request. Decorate only the outgoing dev response outside `packages/start/src/pageCache.ts` storage. Test `packages/start/src/__tests__/start.test.ts`, `apps/realworld/test/server.test.ts` through `apps/realworld/dev.ts`, and `apps/realworld/test/build.test.ts` against production. In development, verify that a missing article and a signed-out Settings redirect each produce zero failure reports (SC-003). Use test-only fault injection in isolated builds. Compare two Sessions and signed-out output before and after revalidation in `apps/realworld/test/page-cache.test.ts`. Confirm import isolation in `apps/realworld/test/architecture.test.ts`.

**Structure Decision**: Keep report presentation in Vite and request scope in `start`. No production monitoring API. Update `apps/docs/content/docs/vite.mdx` with realworld `<include>` only, `README.md` tables and `CONTEXT.md` first-finding wording. Regenerate API via `pnpm --filter docs generate:api`. No migration or generated file edits. Close 5.3 and amend 2.16 only after both tracks pass [verification](quickstart.md).

## Complexity Tracking

No constitutional exceptions. The dependency is a start condition, not a waiver.
