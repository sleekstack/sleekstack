# Implementation Plan: Match Middleware to guarded paths

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [004](spec.md)

**Input**: `specs/004-match-middleware-paths/spec.md`, ROADMAP.md 5.4 (2.4)

## Summary

Extend the existing Middleware helper with optional router patterns. Match the effective path once after configured rewrites. Limit Conduit's login check to guarded Pages while keeping language handling unrestricted and authorization independent.

## Technical Context

- **Language/Version**: TypeScript ^5.8 and Effect ^4.2.1.
- **Primary Dependencies**: `@sleekstack/start`, `@sleekstack/router` match and stripBase, discovered Middleware, `@sleekstack/i18n` and existing Session services.
- **Storage**: Request-local path and decision. Existing SQLite and Session cookie only.
- **Testing**: Vitest 4, Web Request and Response, jsdom 29, Test app and two-account cache checks.
- **Target Platform**: Node server with browser navigation regression coverage.
- **Project Type**: Server package and reference app.
- **Performance Goals**: One restricted invocation per guarded request even with overlap. Zero for public articles and terminal redirects.
- **Constraints**: Preserve all-path default, redirect order, method, body, query, Locale segment, headers and private access checks.
- **Scale/Scope**: Five guarded destinations in two languages, two public visits and six Settings visits. No host or header conditions.

**Dependencies**: None. Use the existing router and configured rule order. Later request conditions must keep the same effective-path handoff. No dependency on pending browser behavior in 001.

## Constitution Check

### Before Phase 0: pass

I. Conduit needs public article reads without a guarded login check. II. `start` owns dispatch. Reuse router matching as required by ROADMAP.md instead of a second TanStack router. III. Preserve Middleware Effect requirements, RPC and Controller Schema decoding. IV. Keep Node and SQLite. V. A path match is not authorization. Retain private server checks, browser Loader and Session isolation.

### After Phase 1: pass for design

I. The path matrix and account tests below cover direct and browser entry. II. The callable default export and existing router import boundary remain. No discovery, Analyzer or file convention change. III. `MiddlewareResult` and typed service requirements remain intact. IV. No external dependency. V. Verify private, no-store, bypass of both Shared page reads and writes and signed-out revalidation. Compare two accounts and a visitor. No roadmap start condition. Implementation checks remain pending.

## Project Structure

### Documentation (this feature)

`specs/004-match-middleware-paths/`: [plan](plan.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md), [verification](quickstart.md).

### Source Code (repository root)

- **FR-001/002:** Extend `packages/start/src/middleware.ts` and pass the effective base in `packages/start/src/start.ts`. Reuse `packages/start/src/rules.ts` matching semantics and the existing export in `packages/start/src/index.ts`. Cover omitted and empty options, overlap, variables, near matches, headers, redirects and rewritten requests in `packages/start/src/__tests__/start.test.ts`. Check default discovery and explicit override in `packages/start/src/__tests__/discovered.test.ts`.
- **FR-003/005:** In `apps/realworld/middleware.ts` separate language handling from the restricted `asViewer` call. Feed it the generated guarded path values. Use `apps/realworld/server.ts` bases. Verify invocation counts and German headers in `apps/realworld/test/server.test.ts` and `apps/realworld/test/i18n.test.ts`.
- **FR-004:** Retain `apps/realworld/app/(guarded)/layout.tsx`, `apps/realworld/modules/shared/loaders.ts` and `apps/realworld/modules/identity/services/session.ts`. Check Settings directly and through `startRouter` as each of two owners and signed out (SC-001). Verify that only the owner sees their settings and My articles. Test expired Session navigation, private method refusal and account isolation in `apps/realworld/test/auth.test.ts`, `apps/realworld/test/server.test.ts` and `apps/realworld/test/article.test.ts`. Exercise `apps/realworld/test/page-cache.test.ts` before and after revalidation.

**Structure Decision**: Keep one root callable and one router grammar. Update `apps/docs/content/docs/server.mdx` using `<include>` of `apps/realworld/middleware.ts`, `README.md` tables and `CONTEXT.md` Middleware wording. Regenerate API via `pnpm --filter docs generate:api`. No manual generated edits or required migration. Close 5.4 and update 2.4 only after [verification](quickstart.md).

## Complexity Tracking

No constitutional exceptions.
