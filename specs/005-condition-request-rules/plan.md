# Implementation Plan: Host and header conditions for request rules

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/005-condition-request-rules/spec.md` (roadmap 5.5).

## Summary

Extend the existing start rules so Conduit redirects only its legacy host, labels only partner traffic and routes a reading alias without changing its address. Use one immutable request snapshot for all three groups.

## Technical Context

**Language/Version**: TypeScript ^5.8.0, Effect ^4.2.1, Node 22.

**Primary Dependencies**: `@sleekstack/start`, `@sleekstack/router` match/fill and Fetch URL/Headers.

**Feature dependencies**: None. Coordinate the routed path with 004 if present. Language selection stays in Middleware, not host rules.

**Storage**: No new storage; keep the existing Shared page cache.

**Testing**: Vitest 4, realworld Fetch and jsdom integration, TypeScript and Analyzer checks.

**Target Platform**: Node request handling and browser hydration of rewrites.

**Project Type**: pnpm 11 and Turbo framework monorepo with a reference app.

**Performance Goals**: One ordered pass per rule group, stop at the first destination. No body read, DNS or extra routing pass.

**Constraints**: Exact conditions, raw query order, same-origin rewrites and existing security checks.

**Scale/Scope**: Three rule groups; one Conduit legacy path, partner label and alias.

## Constitution Check

### Pre-research (Phase 0): PASS

Constitution 1.0.0. I: Conduit legacy links and partner requests. II: `@sleekstack/start` owns rule selection, not Middleware. III: pure predicates; retain Effect Middleware and existing RPC decoding. IV: no service or database change. V: conditions confer no access; keep server guards. Roadmap 5.5 is not conditional. Respect the dependencies above before implementation.

### Post-design (Phase 1): PASS

- I and II: Test original and routed paths in start, server and auth suites, including skipped and competing rules.
- III and architecture: Keep request and response maps separate. No import boundary, discovery or diagnostic change. Retain `apps/realworld/test/architecture.test.ts`. No new AnalyzeCode planned. Any new code requires an ERROR_CODES entry and `apps/docs/content/docs/errors.mdx` coverage.
- IV and V: Check a guarded alias and cached answer isolation. Session bypass and private, no-store must survive; no change to revalidation. Local verification uses Node and SQLite.
- Release: these are design checks, not test results. Run [verification](quickstart.md) for all affected areas. Report failures and skipped checks. Do not mark 5.5 complete or revise the 2.5 limitation in `ROADMAP.md` before acceptance passes.

## Project Structure

### Documentation (this feature)

`specs/005-condition-request-rules/` contains [the spec](spec.md), [this plan](plan.md), [research](research.md), [data model](data-model.md), [interface contract](contracts/interface.md) and [quickstart](quickstart.md).

### Source Code (repository root)

- `packages/start/src/rules.ts`: share optional condition fields and eligibility logic; normalize merged output names. `packages/start/src/start.ts`: snapshot before Middleware, preserve precedence and attach headers per answer. Keep existing exports in `packages/start/src/index.ts`.
- `apps/realworld/server.ts`: scope the redirect, add partner label and ordered alias rules. Preserve `apps/realworld/middleware.ts` and its guarded route check.
- `packages/start/src/__tests__/start.test.ts`: unconditional compatibility, case, multiple inputs, conflicts, 307/308, original versus routed paths, request preservation. `apps/realworld/test/server.test.ts`: replace unconditional host expectation and cover the full host/header matrix. `apps/realworld/test/article.test.ts`: hydrate all four alias outcomes without changing the address or query. `apps/realworld/test/auth.test.ts` and `apps/realworld/test/page-cache.test.ts`: guarded aliases and Session regressions.

**Structure Decision**: `@sleekstack/start` owns rule selection, not Middleware. Keep the existing package and app boundaries. See [research](research.md) for rejected alternatives.

**Documentation at implementation**: Update `apps/docs/content/docs/server.mdx` with realworld `<include>` samples only, the relevant tables in `README.md`, `packages/start/README.md` and `apps/realworld/README.md`, and API source comments. Regenerate API pages via `pnpm --filter docs generate:api`. Let Vite generate declarations. Optional fields require no caller migration. Document the changed demo host.

## Complexity Tracking

No constitutional exceptions.
