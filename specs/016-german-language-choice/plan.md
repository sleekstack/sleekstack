# Implementation Plan: German pages and language choice

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: `specs/016-german-language-choice/spec.md`

## Summary

Translate article, editor and settings through checked Catalogs. Save a browser choice only on a deliberate switch. Resolve direct Home entry before Shared page access and keep explicit URLs authoritative.

**Dependencies**: 7.4 extends 2.12. No prerequisite feature. Supply segment mode to 017 and 019 without depending on either.

## Technical Context

**Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 24 reference runtime.

**Primary Dependencies**: @sleekstack/i18n owns Catalogs, Translator and negotiation. Conduit owns choice policy and the Controller. @sleekstack/start owns request isolation.

**Storage**: One persistent host-only choice cookie, separate from the Session. No account field.

**Testing**: Vitest 4, jsdom, realworld request tests and Standalone server checks. See [quickstart](quickstart.md).

**Target Platform**: Node and browsers, Vite 8 development and production builds.

**Project Type**: pnpm and Turbo monorepo, framework packages and Conduit reference app.

**Performance Goals**: No preference lookup during anonymous rendering. At most one language redirect on direct entry.

**Constraints**: Decode the switch with Schema. Handle Draft, upload and RPC failures by tag and field. Keep existing server authorization and signedIn Loader.

**Scale/Scope**: Three task Pages, two languages, direct and browser entry, two accounts and a signed-out reader.

## Constitution Check

### Pre-research gate

- I. Realworld first: Translate article, editor and settings through checked Catalogs. Save a browser choice only on a deliberate switch. Resolve direct Home entry before Shared page access and keep explicit URLs authoritative.
- II. One way per job: @sleekstack/i18n owns Catalogs, Translator and negotiation. Conduit owns choice policy and the Controller. @sleekstack/start owns request isolation. Wrap TanStack review: no framework-independent TanStack primitive owns this server and document policy. Keep the existing router, Query integration and Cache.
- III. Typed Effects: Decode the switch with Schema. Handle Draft, upload and RPC failures by tag and field. Keep existing server authorization and signedIn Loader.
- IV. Local defaults: Node and SQLite remain sufficient. No new external driver or service.
- V. Privacy: Session requests bypass Shared page reads and writes and receive `Cache-Control: private, no-store`. Revalidation uses fresh anonymous services. Compare both accounts and a signed-out reader before and after it.

**Pre-research result:** Design may proceed under Constitution 1.0.0. The dependency conditions above apply before implementation.

### Post-design gate

- I and II: Require unique task/message pairs and Catalog parity. For all three Pages, compare an independent inventory of site text and accessible labels with both Catalogs across direct and browser entry. Fail on missing, unexpected or untranslated messages or any translation change to an authored value. Require cookie persistence and blocked storage checks, plus equal German tag HTML and Loader data across opposite choices. The package and realworld tests below are release gates, not reported results.
- III and IV: Keep Catalogs in the App Directory. Pass localized labels or typed message selectors into shared controls, never import a Page from a Module. Use the existing Controller convention. Enforce the import rules in `apps/realworld/test/architecture.test.ts`. No new file convention or Analyzer diagnostic is needed. Use existing discovery and generators.
- V: [Interface](contracts/interface.md) separates anonymous variants by configured origin, locale and pathname plus ordered query. Invalidate by locale-neutral pathname across all variants. Test public HTML and encoded Loader data separately. Use the same identity for 020 refresh, 021 completion and 022 export.

**Post-design result:** Pass for design. No exception requested. Implementation and release checks remain pending.

## Project Structure

### Documentation (this feature)

`specs/016-german-language-choice/` contains [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/interface.md](contracts/interface.md) and [quickstart.md](quickstart.md).

### Source Code (repository root)

- `packages/i18n/src/i18n.ts`: add an Effect-compatible supported-choice decoder beside negotiate; retain regional matching and zero-weight exclusion. Test in `packages/i18n/src/__tests__/i18n.test.ts`.
- `apps/realworld/app/_messages.ts`, `apps/realworld/app/_footer.tsx`, new `apps/realworld/app/language/route.ts` and `apps/realworld/middleware.ts`: separate saving from entry selection. Correct the guard to use the resolved Base, not header presence.
- `apps/realworld/app/article/[slug]/page.tsx`, `apps/realworld/app/article/[slug]/error.tsx`, `apps/realworld/app/profile/_profile.tsx` and `apps/realworld/modules/articles/presentation/preview.tsx`: localize article, comment, follow and favorite states, including intercepted reads.
- `apps/realworld/app/(guarded)/editor/_editor.tsx`, `apps/realworld/app/(guarded)/settings/page.tsx`, `apps/realworld/app/(guarded)/settings/_my-articles.tsx`, `apps/realworld/modules/shared/field.tsx` and `apps/realworld/modules/shared/form.tsx`: cover labels, validation, feedback and redirects. Keep service responses unchanged.
- `packages/start/src/pageCache.ts`: strip credentials from anonymous work. Cover isolation in `packages/start/src/__tests__/start.test.ts`. Update footer and English language assertions in `apps/realworld/test/i18n.test.ts`. Extend `apps/realworld/test/article.test.ts`, `apps/realworld/test/auth.test.ts`, `apps/realworld/test/no-script.test.ts` and `apps/realworld/test/page-cache.test.ts`.

**Structure Decision**: Keep Catalogs in the App Directory. Pass localized labels or typed message selectors into shared controls, never import a Page from a Module. Use the existing Controller convention. Extend the existing packages rather than creating a second implementation.

### Documentation and release

Update `apps/docs/content/docs/i18n.mdx` using `<include>` of realworld files only. Update `README.md`, the relevant package README tables, `apps/realworld/README.md` and the Language choice entry in `CONTEXT.md`. Regenerate the API reference with `pnpm --filter docs generate:api`. Let Vite generate declarations. Record required app changes in `apps/docs/content/docs/upgrading.mdx`. Run [all affected checks](quickstart.md) before updating `ROADMAP.md` and the original limitation.

## Complexity Tracking

No constitutional violations.
