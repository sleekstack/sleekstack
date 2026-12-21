# Implementation Plan: Evaluate TanStack DB for My articles

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [036](spec.md)

**Input**: `specs/036-evaluate-tanstack-db/spec.md`

## Summary

Run the same Conduit scenarios against the existing Table and a temporary live collection in My articles. Test whether collection membership can replace local row maintenance without taking ownership of Article records. Compare behavior and recurring work before recommending any change.

**Dependencies:** Only roadmap 3.3 is required and marked done in `ROADMAP.md`. Repeat its baseline first. Phase 9 and server items 10.1 to 10.4 are independent. No server ORM or Migration work.

## Technical Context

**Language/Version**: TypeScript 5, JSX, Node 22, pnpm 11.1.3.\
**Primary Dependencies**: Effect 4.2.1, SleekStack Query, model, Table and UI, Query Core 5.104.1 and Table Core 9.3.1. Isolated candidates: `@tanstack/db@1.0.0-rc.1.8` and `@tanstack/query-db-collection@1.5.4`. Compatibility unproven.\
**Storage**: In-memory viewer-scoped membership. Existing AtomStore Identity Map and Query cache. SQLite server unchanged.\
**Testing**: Vitest, jsdom, server render and hydration checks, TypeScript and `sleekstack check`.\
**Target Platform**: Conduit settings Page on Node and in the browser.\
**Project Type**: Client integration comparison, not a new package.\
**Performance Goals**: No extra hydration fetch, no live subscriptions after disposal. No latency claim.\
**Constraints**: One Query client per scope, one Identity Map, service writes only, no production dependency or new public API.\
**Scale/Scope**: Two variants, three views, two accounts plus sign-out, two mixed deletes per scenario and a multi-page fixture.

## Constitution Check

`.specify/memory/constitution.md` v1.0.0. These are design checks. The trial still needs evidence.

| Principle           | Pre-research                                          | Post-design                                                                                                     |
| ------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| I. Realworld first  | Pass: settings edits and refused deletes              | Pass: paired Conduit tests with real feed and detail observations                                               |
| II. One way per job | Pass: apply Wrap TanStack and `TANSTACK.md`           | Pass: Query owns client lifecycle, model owns identity, Table owns interactions. Reject a second authority.     |
| III. Typed Effects  | Pass: retain RPC Schemas                              | Pass: Record Adapter reads and typed service writes, per-row failures, no new endpoint                          |
| IV. Local defaults  | Pass: no external service                             | Pass: local SQLite and current Migrations unchanged                                                             |
| V. Privacy          | Pass: preserve server authorization and Session rules | Pass: viewer keys, delayed completion and account-switch tests. No change to Shared page cache or revalidation. |

Architecture and release: pass for planning. Test the trial-only import boundary. Keep SleekStack responsible for Effect integration, public API and lifecycle. No new file convention, Analyzer code or generated edits. No product documentation change for a discarded trial. Any adoption requires separate review, guide with realworld includes, README, generated API and upgrade notes if breaking. Do not close 10.5 without evidence.

## Project Structure

### Documentation (this feature)

`specs/036-evaluate-tanstack-db/`: [spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [interface](contracts/interface.md), [quickstart](quickstart.md). Future comparison: `decision.md` here.

### Source Code (repository root)

- `apps/realworld/app/(guarded)/settings/_my-articles.tsx` and `apps/realworld/modules/shared/loaders.ts`: baseline and Loader. Proposed `apps/realworld/test/my-articles-trial.tsx`: test-only settings variant. Mount via the test harness, not a shipped switch.
- `apps/realworld/modules/articles/application/lists.ts`, `apps/realworld/modules/articles/application/record.ts`, `apps/realworld/modules/articles/infrastructure/index.ts` and `apps/realworld/app/(guarded)/editor/_editor.tsx`: trace invalidation, ingestion, adapter and slug replacement without modifying other views.
- `packages/query/src/client.ts`, `packages/model/src/adapter.ts`, `packages/table/src/table.ts`: existing boundaries. Proposed `packages/query/src/__tests__/collection-trial.test.ts`: peer/client identity, subscriptions and disposal. Reuse `packages/model/src/__tests__/adapter.test.ts` and `packages/table/src/__tests__/table.test.tsx` for regressions.
- Proposed `apps/realworld/test/my-articles-trial.test.ts`: paired scenarios. Reuse `apps/realworld/test/article.test.ts`, `apps/realworld/test/records.test.ts`, `apps/realworld/test/feed.test.ts` and `apps/realworld/test/identity.test.ts`. Enforce trial isolation in `apps/realworld/test/architecture.test.ts`.

**Structure Decision**: Phase 0 identified local reconciliation as the work to challenge. Phase 1 limits the trial to membership. Verify the package lifecycle first, then compare the same seeded flows and trace ownership. Record removed, retained and added work. Retain phase 3 on missing proof, regression or no net simplification. Remove temporary wiring after comparison.

## Complexity Tracking

No constitutional exceptions. A second Identity Map is a rejection condition, not an exception.
