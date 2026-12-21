# Implementation Plan: Stream the first Shared page render

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [021](spec.md)

**Input**: `specs/021-stream-shared-pages/spec.md`

## Summary

Send the existing Conduit Loading page immediately on a cold signed-out GET. Capture the stream during delivery. Save one complete public response only when the renderer and body both finish successfully and the revision still matches.

## Technical Context

**Language/Version**: TypeScript 5.8+, Effect 4.2.x.

**Primary Dependencies**: `@sleekstack/ui`, `@sleekstack/router`, `@sleekstack/start`, 020 Cache protocol, Web Streams and Node streams.

**Storage**: Per-attempt byte buffer, then the existing versioned Shared page copy. No new table.

**Testing**: Vitest 4, controlled Loader, stream reader, DOM hydration and Node disconnect tests.

**Target Platform**: Node and SQLite, browser document delivery.

**Project Type**: Server renderer, router and reference app in a pnpm monorepo.

**Performance Goals**: Header and waiting state before Loader release on both paths. One render for successful cold delivery plus replay. Memory proportional to one response per in-flight capture.

**Constraints**: No waiting for final Metadata before shell. No partial reuse, second hydration payload or change to browser navigation.

**Scale/Scope**: Roadmap 8.4 extends 2.7. English Home and travel, all configured variants for privacy.

**Dependencies**: Implementation requires [002](../002-streamed-metadata/spec.md) (5.2) and [020](../020-refresh-stale-pages/spec.md) (8.3). Consume 016–019's resolved origin, locale and path/query when configured. Never key by preference. No dependency on export.

## Constitution Check

| Principle | Pre-research                                           | Post-design                                                                                            |
| --------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| I         | Pass: Home and travel already have a Loading page.     | Pass: direct visits and warm replay tested in Conduit, not just UI.                                    |
| II        | Pass: start owns sharing, router and UI own rendering. | Pass: reuse 002 swaps and 020 commit; TanStack Query does not own HTML streams.                        |
| III       | Pass: retain typed Loader and missing outcomes.        | Pass: typed server observer distinguishes navigation, failure and cancellation. No new wire input.     |
| IV        | Pass: no service needed.                               | Pass: Node cancellation chain, same local Cache and SQLite.                                            |
| V         | Pass: private renders must never be captured.          | Pass: require clean completion, anonymous revalidation and two-account comparisons around publication. |

## Project Structure

### Documentation (this feature)

`specs/021-stream-shared-pages/`: [plan](plan.md), [research](research.md), [data model](data-model.md), [interface](contracts/interface.md), [verification](quickstart.md).

### Source Code (repository root)

- `packages/ui/src/stream.ts`: report terminal boundary and transfer outcomes. Check nested ordering, interruption and Metadata once in `packages/ui/src/__tests__/stream.test.ts` and `packages/ui/src/__tests__/hydrate.test.ts`.
- `packages/router/src/loader.ts`, `packages/router/src/server.ts`: combine Loader exits and missing or redirect decisions with completion. Test before and after shell in `packages/router/src/__tests__/stream.test.ts`.
- `packages/start/src/pageCache.ts`, `packages/start/src/start.ts`, `packages/start/src/services.ts`: capture only eligible cold GETs, track cookie writes to completion and drain preparation. `packages/start/src/node.ts`: propagate cancellation through `inDocument` and `send`. Cover replay, split UTF-8, concurrent readers and disconnects in `packages/start/src/__tests__/start.test.ts` and `packages/start/src/__tests__/node.test.ts`.
- Exercise `apps/realworld/app/(home)/loading.tsx` and `apps/realworld/app/_home.tsx` through `apps/realworld/test/page-cache.test.ts` and `apps/realworld/test/build.test.ts`. Hold the data source in tests only. Preserve `apps/realworld/server.ts` CSP.

**Structure Decision**: Keep existing UI → router → start responsibilities without new imports across layers or new conventions. No Analyzer change or mandatory migration. Update `CONTEXT.md`, `apps/docs/content/docs/cache.mdx`, `apps/docs/content/docs/routing.mdx`, realworld `<include>` samples, relevant `README.md` tables and generated API via `generate:api`. Close only the tested 2.7 limitation and 8.4 in `ROADMAP.md` after checks.

## Integration order

Test failure, cancellation, publication and privacy before enabling capture. Verify the isolated reader and observer reject excluded attempts before connecting to 020's conditional commit. Cold attempts use the shared `pageVersions.read` and `pageVersions.commit` without a refresh claim. Only stale refresh uses the ownership extension. Repeat the tests through the built server.

## Complexity Tracking

No constitutional exceptions.
