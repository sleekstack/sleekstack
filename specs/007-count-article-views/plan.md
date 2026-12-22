# Implementation Plan: Count and display article views

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/007-count-article-views/spec.md` (roadmap 5.7).

## Summary

Separate preparation from a committed opening. For each full Page or modal opening, read the published article, stable id and count together in one SQL statement. Render only that result, never a prepared Article paired with a later count. The trusted router dispatches once per opening, keyed by stable article id within that scope, never by reader. After-work applies one unit per successful write. The public RPC cannot verify a browser mount or prevent independent valid calls. The total is not evidence of human reading.

## Technical Context

**Language/Version**: TypeScript ^5.8.0, Effect ^4.2.1, Node 22.

**Primary Dependencies**: Conduit Articles Module, generated RPC, `@sleekstack/router`, `@sleekstack/start` and `@sleekstack/db`.

**Feature dependencies**: None. Reuse 001’s winning-navigation check when available. Preserve the 006 intercept path. If 002 defers the actual article, require successful boundary completion before counting; do not use shell delivery as success.

**Storage**: Existing SQLite articles.views, Migration 0003. Preserve Postgres-compatible arithmetic. No new Migration.

**Testing**: Vitest 4, realworld Fetch and jsdom integration, TypeScript and Analyzer checks.

**Target Platform**: Node HTML including scriptless GET, hydrated browser and Intercepting route.

**Project Type**: pnpm 11 and Turbo framework monorepo with a reference app.

**Performance Goals**: One dispatch per committed router opening, with an atomic update outside reading latency. No retry on failure. No extra hover or hydration writes.

**Constraints**: No identities, durable queue, optimistic total or REST shape change. Keep direct article content nondeferred unless completion is observable.

**Scale/Scope**: One aggregate per article, two reading surfaces and a per-opening registration scope.

## Constitution Check

### Pre-research (Phase 0): PASS

Constitution 1.0.0. I: Conduit full article and Your Feed modal. II: Articles owns totals; router owns successful presentation; start owns After-work. III: Schema-decoded RPC and typed NotFound; isolate counting errors. IV: existing SQLite and no broker. V: no reader history or public Session data. Roadmap 5.7 is not conditional. Respect the dependencies above before implementation.

### Post-design (Phase 1): PASS

- I and II: Verify exact deltas with direct Db reads and controlled completion. Cover slug reassignment before and after the read, late preparation, interruption, concurrency, failures and both editor entry paths.
- III and architecture: Capture services at registration, never import server code into Pages or start into router. Test lifecycle and existing Module boundaries. Retain `apps/realworld/test/architecture.test.ts`. No new AnalyzeCode planned. Any new code requires an ERROR_CODES entry and `apps/docs/content/docs/errors.mdx` coverage.
- IV and V: No change to Page sharing: article HTML remains unshared. Preserve existing Article viewer fields and access rules. Add no reader identity for counting. Verify public Article Schema, editor and REST compatibility. Local verification uses Node and SQLite.
- Release: these are design checks, not test results. Run [verification](quickstart.md) for all affected areas. Report failures and skipped checks. Do not mark 5.7 complete or revise the 2.14 limitation in `ROADMAP.md` before acceptance passes.

## Project Structure

### Documentation (this feature)

`specs/007-count-article-views/` contains [the spec](spec.md), [this plan](plan.md), [research](research.md), [data model](data-model.md), [interface contract](contracts/interface.md) and [quickstart](quickstart.md).

### Source Code (repository root)

- `packages/router/src/resolve.ts`, `packages/router/src/server.ts`, `packages/router/src/history.ts` and `packages/router/src/index.ts`: expose a typed per-render registration, release at successful response or current destination mount only. Keep hydration inert. Reuse `packages/start/src/services.ts` After-work unchanged.
- `apps/realworld/modules/articles/domain/model.ts` and `apps/realworld/modules/articles/index.ts`: snapshot and input Schemas. `apps/realworld/modules/articles/services/articles.ts`: project `{ article, id, views }` together by slug and increment separately by captured id. `apps/realworld/server/articles-api.rpc.ts`: expose `readArticle` and `recordView` separately. `apps/realworld/modules/shared/loaders.ts`: remove write flag; exclude snapshot from hover and edit lists.
- `apps/realworld/app/article/[slug]/page.tsx` and `apps/realworld/app/(guarded)/feed/@modal/(..)article/[slug]/page.tsx`: replace the ordinary article read with a fresh opening-scoped Loader, render its nested Article and pass the same snapshot to one shared count Component in proposed `apps/realworld/app/_article-views.tsx`.
- `packages/router/src/__tests__/router.test.ts`, `packages/router/src/__tests__/navigation.test.ts` and `packages/router/src/__tests__/intercept.test.ts`: render success, failed or stale mount, hydration, retained content and reopen. `packages/start/src/__tests__/start.test.ts`: After-work order and failure isolation.
- `apps/realworld/test/views.test.ts`: replace simulated get-with-flag with real visits and targeted Db checks. `apps/realworld/test/article.test.ts`, `apps/realworld/test/feed.test.ts`, `apps/realworld/test/articles.test.ts` and `apps/realworld/test/rest.test.ts`: hover, modal, favorite, editor, identity, atomicity and API compatibility.

**Structure Decision**: Articles owns totals; router owns successful presentation; start owns After-work. Keep the existing package and app boundaries. See [research](research.md) for rejected alternatives.

**Documentation at implementation**: Update `apps/docs/content/docs/server.mdx` with realworld `<include>` samples only, the relevant tables in `README.md`, `packages/router/README.md` and `apps/realworld/README.md`, and API source comments. Regenerate API pages via `pnpm --filter docs generate:api`. Let Vite generate declarations. Update `packages/start/README.md` and `apps/docs/content/docs/upgrading.mdx` for callers of the old demo view flag. Generate RPC declarations with Vite.

## Complexity Tracking

No constitutional exceptions.
