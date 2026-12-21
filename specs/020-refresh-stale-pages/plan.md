# Implementation Plan: Stale-while-revalidate for Shared pages

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [020](spec.md)

**Input**: `specs/020-refresh-stale-pages/spec.md`

## Summary

Let signed-out visitors read Home and tag feeds for up to 30 seconds after the existing 60 seconds of freshness. Elect one anonymous refresh per variant. Replace the complete response only if publication has not invalidated it. Keep first delivery unchanged.

## Technical Context

**Language/Version**: TypeScript 5.8+, Effect 4.2.x.

**Primary Dependencies**: `@sleekstack/start`, `@sleekstack/cache`, `@sleekstack/router`, Effect Clock and Db. No new library.

**Storage**: Memory and databaseCache. Add generation and ownership rows with the existing cache table initialization, not an app Migration.

**Testing**: Vitest 4, test clock, controlled Effects, two database clients and Conduit requests.

**Target Platform**: Node, SQLite default; keep SQL compatible with Postgres.

**Project Type**: pnpm framework monorepo and reference app.

**Performance Goals**: Ten stale reads finish before one delayed refresh. An unrelated tag progresses independently.

**Constraints**: Zero stale allowance by default. No renewal on failure. No stale delivery at equality with hard expiry. No Session data in either representation.

**Scale/Scope**: Roadmap 8.3 extends 2.7. English Home and travel are required; repeat variant isolation for configured locales.

**Dependencies**: No roadmap prerequisite. Coordinate with 016 choice, 017 configured origins, 018 public values and 019 preparation. Share `pageVersions.read` and `pageVersions.commit` with 019 regardless of delivery order. Only positive stale allowance requires the optional `claim`, `renew` and `release` extension. 021 consumes it. TanStack Query remains responsible for list data, not server response lifetime.

## Constitution Check

| Principle | Pre-research                                                   | Post-design                                                                                      |
| --------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| I         | Pass: Conduit needs a readable Global Feed during refresh.     | Pass: opt in through server.ts and test counts and publication in page-cache.test.ts.            |
| II        | Pass: start owns response policy; Cache owns tag invalidation. | Pass: one structural store protocol, no second cache or import boundary.                         |
| III       | Pass: preserve typed Loader and request Effects.               | Pass: typed claim and commit outcomes, Schema decode on read. No RPC or Controller input change. |
| IV        | Pass: no external coordinator.                                 | Pass: test identical generation and ownership behavior in memory and SQLite.                     |
| V         | Pass: Sessions must never enter reuse.                         | Pass: clean GET, final private headers, conditional commit and two-account tests in both orders. |

## Project Structure

### Documentation (this feature)

`specs/020-refresh-stale-pages/`: [plan](plan.md), [research](research.md), [data model](data-model.md), [interface](contracts/interface.md), [verification](quickstart.md).

### Source Code (repository root)

- `packages/cache/src/cache.ts`, `packages/cache/src/memory.ts`, `packages/cache/src/database.ts`: versioned reads, single-owner claims, conditional replacement and atomic tag invalidation. Test equality, crash recovery, concurrent writers and empty-key invalidation in `packages/cache/src/__tests__/cache.test.ts`.
- `packages/start/src/pageCache.ts`, `packages/start/src/start.ts`, `packages/start/src/services.ts`: validate stale seconds, choose the variant, isolate request services, supervise refresh and enforce final headers. Exercise deadlines, failure exits, legacy configuration and forced preparation in `packages/start/src/__tests__/start.test.ts`.
- `packages/router/src/loader.ts`, `packages/router/src/server.ts`: reuse 019's server render outcome or observe failed Loader exits before recovery. Test in `packages/router/src/__tests__/stream.test.ts`.
- `apps/realworld/server.ts`: opt in. Keep `apps/realworld/app/(home)/page.tsx` and `apps/realworld/app/(home)/tag/[tag]/page.tsx` at 60. Exercise publication in `apps/realworld/modules/articles/services/articles.ts` via `apps/realworld/test/page-cache.test.ts`.

**Structure Decision**: Extend existing packages and imports. No new file convention, Analyzer code or mandatory app migration. Update `CONTEXT.md`, `apps/docs/content/docs/cache.mdx` with a realworld `<include>`, relevant `README.md` tables and generated API via `generate:api`. Update `ROADMAP.md` 2.7 and 8.3 only after acceptance and area checks pass.

## Integration order

Test deadlines, failure, publication and privacy first. Verify Session bypass, anonymous generation, Loader completion and conditional replacement with a recording store before connecting refresh or enabling Conduit. Repeat all cases with real stores.

## Complexity Tracking

No constitutional exceptions.
