# Implementation Plan: Locale domains

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: `specs/017-locale-domains/spec.md`

## Summary

Resolve an allowed public host before rules and cache access. Select language independently of Base. Use the same origin for canonical URLs, switches, navigation and anonymous reuse. Preserve segment mode without mappings.

**Dependencies**: 7.5 requires 005 (5.5 host conditions), 016 (7.4 entry rules) and 018 (8.1 trusted public values). Block implementation until all three contracts are available. 019 is not required.

## Technical Context

**Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 24 reference runtime.

**Primary Dependencies**: @sleekstack/start owns trusted address resolution and variant identity. @sleekstack/router carries locale beside Base. @sleekstack/i18n selects the Translator. The CLI wires the Node adapter.

**Storage**: Immutable deployment map and existing Cache. No shared credentials between hosts.

**Testing**: Vitest 4, jsdom, realworld request tests and Standalone server checks. See [quickstart](quickstart.md).

**Target Platform**: Node and browsers, Vite 8 development and production builds.

**Project Type**: pnpm and Turbo monorepo, framework packages and Conduit reference app.

**Performance Goals**: One validated map lookup per request. At most one redirect for an old German segment on a canonical article path.

**Constraints**: Decode the map at startup. Expose a typed configuration failure and reject unknown authorities before rules. Preserve all Controller and RPC decoding.

**Scale/Scope**: Two secure origins, two languages, one article namespace, mapped and unmapped modes.

## Constitution Check

### Pre-research gate

- I. Realworld first: Resolve an allowed public host before rules and cache access. Select language independently of Base. Use the same origin for canonical URLs, switches, navigation and anonymous reuse. Preserve segment mode without mappings.
- II. One way per job: @sleekstack/start owns trusted address resolution and variant identity. @sleekstack/router carries locale beside Base. @sleekstack/i18n selects the Translator. The CLI wires the Node adapter. Wrap TanStack review: no framework-independent TanStack primitive owns this server and document policy. Keep the existing router, Query integration and Cache.
- III. Typed Effects: Decode the map at startup. Expose a typed configuration failure and reject unknown authorities before rules. Preserve all Controller and RPC decoding.
- IV. Local defaults: Node and SQLite remain sufficient. No new external driver or service.
- V. Privacy: Session requests bypass Shared page reads and writes and receive `Cache-Control: private, no-store`. Revalidation uses fresh anonymous services. Compare both accounts and a signed-out reader before and after it.

**Pre-research result:** Design may proceed under Constitution 1.0.0. The dependency conditions above apply before implementation.

### Post-design gate

- I and II: Require all four article visits, switch round trips, German-only legacy redirect, both guarded destinations, ambiguous and unknown host rejection, and the 12-visit publication matrix. The package and realworld tests below are release gates, not reported results.
- III and IV: Keep host validation server-side. Transfer only validated public values. Test the browser entry import of the public site reader and forbid access to its services. Enforce the import rules in `apps/realworld/test/architecture.test.ts`. No new file convention or Analyzer diagnostic is needed. Use existing discovery and generators.
- V: [Interface](contracts/interface.md) separates anonymous variants by configured origin, locale and pathname plus ordered query. Invalidate by locale-neutral pathname across all variants. Test public HTML and encoded Loader data separately. Use the same identity for 020 refresh, 021 completion and 022 export.

**Post-design result:** Pass for design. No exception requested. Implementation and release checks remain pending.

## Project Structure

### Documentation (this feature)

`specs/017-locale-domains/` contains [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/interface.md](contracts/interface.md) and [quickstart.md](quickstart.md).

### Source Code (repository root)

- `packages/start/src/node.ts`, `packages/cli/src/commands.ts` and `packages/start/src/start.ts`: validate the map and bind the accepted origin before dispatch. Reuse 005 in `packages/start/src/rules.ts`. In foundation, isolate reads, writes and anonymous revalidation in `packages/start/src/pageCache.ts` by the full resolved tuple without changing neutral invalidation. Bypass Sessions and incomplete tuples before store resolution. Require both-host isolation tests to pass before enabling mappings. US3 verifies publication across the isolated variants.
- `packages/router/src/base.ts`, `packages/router/src/server.ts`, `packages/router/src/history.ts` and `packages/i18n/src/i18n.ts`: carry an optional locale reference through both runtimes. Leave withBase responsible only for path segments.
- `apps/realworld/server.ts`, `apps/realworld/middleware.ts`, `apps/realworld/main.tsx` and `apps/realworld/modules/shared/site.ts`: configure origins through 018 and keep domain and segment decisions consistent. Update `apps/realworld/app/_footer.tsx` and `apps/realworld/app/article/[slug]/_metadata.ts`.
- Test authority handling in `packages/start/src/__tests__/node.test.ts`, `packages/start/src/__tests__/start.test.ts` and `packages/cli/src/__tests__/commands.test.ts`. Test Base separation in `packages/router/src/__tests__/navigation.test.ts` and `packages/i18n/src/__tests__/i18n.test.ts`.
- Add `apps/realworld/test/locale-domains.test.ts`. Extend `apps/realworld/test/build.test.ts`, `apps/realworld/test/i18n.test.ts`, `apps/realworld/test/article.test.ts` and `apps/realworld/test/page-cache.test.ts` for host order, guards, Metadata and release behavior.

**Structure Decision**: Keep host validation server-side. Transfer only validated public values. Test the browser entry import of the public site reader and forbid access to its services. Extend the existing packages rather than creating a second implementation.

### Documentation and release

Update `apps/docs/content/docs/i18n.mdx`, `apps/docs/content/docs/deploy.mdx` using `<include>` of realworld files only. Update `README.md`, the relevant package README tables, `apps/realworld/README.md` and the Locale domain entry in `CONTEXT.md`. Regenerate the API reference with `pnpm --filter docs generate:api`. Let Vite generate declarations. Record required app changes in `apps/docs/content/docs/upgrading.mdx`. Run [all affected checks](quickstart.md) before updating `ROADMAP.md` and the original limitation.

## Complexity Tracking

No constitutional violations.
