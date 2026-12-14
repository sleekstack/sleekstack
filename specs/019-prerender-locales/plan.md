# Implementation Plan: Localized prerendering

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: `specs/019-prerender-locales/spec.md`

## Summary

Expand Home and selected tag paths into English and German targets. Render as a signed-out visitor with live Metadata. Report actual commits and reject writes that lose a race with publication.

**Dependencies**: 8.2 requires 016 (7.4). Reuse 2.7 and 2.12. Neither 017 nor 018 is required: segment mode uses the configured build origin. Supply committed path outcomes to 022. Align generation handling with 020 and 021 without requiring stale reuse or streaming delivery.

## Technical Context

**Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 24 reference runtime.

**Primary Dependencies**: @sleekstack/start owns preparation and eligibility. @sleekstack/router owns route enumeration and render outcome. @sleekstack/cache owns atomic invalidation. The CLI reports outcomes.

**Storage**: Existing memory and SQLite Cache stores plus generation counters. Add an idempotent internal counter table to the database store. Preserve SQL Dialect support.

**Testing**: Vitest 4, jsdom, realworld request tests and Standalone server checks. See [quickstart](quickstart.md).

**Target Platform**: Node and browsers, Vite 8 development and production builds.

**Project Type**: pnpm and Turbo monorepo, framework packages and Conduit reference app.

**Performance Goals**: Enumerate tags once. One preparation per distinct target and zero rerenders on four fresh first hits. No database lock during rendering.

**Constraints**: Use typed per-path outcomes for discovery and render errors. Keep existing decoded publishing RPC and anonymous request services. Distinguish failed Deferred loaders from a successful empty feed.

**Scale/Scope**: Two locales times Home and each selected tag. Verify one popular tag, one empty target, partial failure and concurrent publication.

## Constitution Check

### Pre-research gate

- I. Realworld first: Expand Home and selected tag paths into English and German targets. Render as a signed-out visitor with live Metadata. Report actual commits and reject writes that lose a race with publication.
- II. One way per job: @sleekstack/start owns preparation and eligibility. @sleekstack/router owns route enumeration and render outcome. @sleekstack/cache owns atomic invalidation. The CLI reports outcomes. Wrap TanStack review: no framework-independent TanStack primitive owns this server and document policy. Keep the existing router, Query integration and Cache.
- III. Typed Effects: Use typed per-path outcomes for discovery and render errors. Keep existing decoded publishing RPC and anonymous request services. Distinguish failed Deferred loaders from a successful empty feed.
- IV. Local defaults: Node and SQLite remain sufficient. No new external driver or service.
- V. Privacy: Session requests bypass Shared page reads and writes and receive `Cache-Control: private, no-store`. Revalidation uses fresh anonymous services. Compare both accounts and a signed-out reader before and after it.

**Pre-research result:** Design may proceed under Constitution 1.0.0. The dependency conditions above apply before implementation.

### Post-design gate

- I and II: Require four prepared hits, four current results after publication and no late overwrite. Verify both orders of 12 live visits per language and a nonzero partial-failure report. The package and realworld tests below are release gates, not reported results.
- III and IV: Keep PageStore structural. Do not import Conduit into the CLI or cache package. Before US1, test the shared pageVersions read and commit contract against both stores. Pause rendering after the read and require a second SQLite client to finish invalidation before rendering resumes. Reject the obsolete commit. Enforce the import rules in `apps/realworld/test/architecture.test.ts`. No new file convention or Analyzer diagnostic is needed. Use existing discovery and generators.
- V: [Interface](contracts/interface.md) separates anonymous variants by configured origin, locale and pathname plus ordered query. Invalidate by locale-neutral pathname across all variants. Test public HTML and encoded Loader data separately. Use the same identity for 020 refresh, 021 completion and 022 export.

**Post-design result:** Pass for design. No exception requested. Implementation and release checks remain pending.

## Project Structure

### Documentation (this feature)

`specs/019-prerender-locales/` contains [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/interface.md](contracts/interface.md) and [quickstart.md](quickstart.md).

### Source Code (repository root)

- `apps/realworld/app/(home)/page.tsx` declares one empty parameter set. Reuse selection in `apps/realworld/app/(home)/tag/[tag]/page.tsx`. Share localized Metadata in `apps/realworld/app/_home.tsx` and `apps/realworld/app/_messages.ts`. Set locale targets in `apps/realworld/server.ts`. Verify publication in `apps/realworld/modules/articles/services/articles.ts` still invalidates Home and every encoded tag after commit.
- `packages/router/src/server.ts` and `packages/start/src/start.ts`: resolve neutral staticPaths once, propagate final render outcome, and return a report without losing successful siblings. `packages/start/src/pageCache.ts` applies the same conditional write to live and prepared variants. `packages/cli/src/commands.ts` reports failures by localized path.
- `packages/cache/src/cache.ts`, `packages/cache/src/memory.ts` and `packages/cache/src/database.ts`: reuse or define 020’s optional pageVersions capability on CacheStore and PageStore, forwarded by makeCache. Foundation tests and installs the privacy checks in `packages/start/src/start.ts` and `packages/start/src/pageCache.ts` before enabling versioned access. Bypass Sessions and known ineligible requests before lookup. Use fresh anonymous services for discovery, rendering and revalidation. Require a complete public 200 with no private headers or Set-Cookie before commit. T013 supplies final router evidence; absent evidence blocks writes. US3 verifies integration. Commit compares global and path generations and variant sequence atomically and returns `true` on replacement or `false` on conflict. Only prerenderReport translates the boolean into outcome labels. Use stable global, path, variant lock order and advance counters even on empty invalidations. Only 020 needs the optional claim/renew/release extension. Keep revalidatePath callers unchanged.
- Extend `packages/cache/src/__tests__/cache.test.ts`, `packages/router/src/__tests__/stream.test.ts`, `packages/start/src/__tests__/start.test.ts` and `packages/cli/src/__tests__/commands.test.ts` with barriers, completion failures and store parity.
- Extend `apps/realworld/test/page-cache.test.ts` to parse localized hrefs and neutral Loader keys. Check wrapped Metadata and alternation in `apps/realworld/test/i18n.test.ts`, `apps/realworld/test/site-files.test.ts` and `apps/realworld/test/build.test.ts`.

**Structure Decision**: Keep PageStore structural. Do not import Conduit into the CLI or cache package. Test the same pageVersions contract against both stores and two database clients. Extend the existing packages rather than creating a second implementation.

### Documentation and release

Update `apps/docs/content/docs/cache.mdx`, `apps/docs/content/docs/i18n.mdx`, `apps/docs/content/docs/cli.mdx` using `<include>` of realworld files only. Update `README.md`, the relevant package README tables, `apps/realworld/README.md` and the Shared page entry in `CONTEXT.md`. Regenerate the API reference with `pnpm --filter docs generate:api`. Let Vite generate declarations. Record required app changes in `apps/docs/content/docs/upgrading.mdx`. Run [all affected checks](quickstart.md) before updating `ROADMAP.md` and the original limitation.

## Complexity Tracking

No constitutional violations.
