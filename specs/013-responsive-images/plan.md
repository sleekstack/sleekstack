# Implementation Plan: Responsive images and AVIF

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [013](spec.md)

**Input**: `specs/013-responsive-images/spec.md`, roadmap 7.1.

## Summary

Give Conduit's published cover native width selection and AVIF with WebP fallback. Use Storage's existing per-key serialization and retire every size with its publication. Leave avatar density choices alone.

## Technical Context

- **Language/Version**: TypeScript 5.8+, Effect 4, Node 24.
- **Primary Dependencies**: `@sleekstack/ui`, `@sleekstack/storage`, sharp 0.35, realworld Article Schema and 011 publication lifecycle. No new runtime dependency.
- **Storage**: existing memory and disk Storage, current publication in 011's Db. No separate cache service.
- **Testing**: Vitest 4, sharp decode and encode counts, SSR, hydration and cold browser network checks.
- **Target Platform**: Node and browsers with WebP, optionally AVIF.
- **Project Type**: pnpm monorepo, framework packages and Conduit.
- **Performance Goals**: one cover transfer per cold load, zero new encodes for four repeated matching requests.
- **Constraints**: no enlargement, 40 MP ceiling, no stale or pending disclosure. A changed rounding table must not change density markup.
- **Scale/Scope**: two offered widths, two formats, one Article Page. Not remote resizing.

## Constitution Check

| Principle           | Before Phase 0                                   | After Phase 1                                                                                                              |
| ------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| I. Realworld first  | Pass: article readers need smaller covers.       | Pass: article and responsive tests cover all four combinations and absence.                                                |
| II. One way per job | Pass: UI owns markup, Storage owns Image sizes.  | Pass: extend `Image` and `serve`; native selection and sharp need no TanStack replacement.                                 |
| III. Typed Effects  | Pass: existing Loader and Controller boundaries. | Pass: Schema dimensions and query validation, typed resize failures mapped to HTTP. No new RPC.                            |
| IV. Local defaults  | Pass: existing Node/SQLite path.                 | Pass: memory and disk tests share the same resize rules.                                                                   |
| V. Privacy          | Pass: 011 owns author checks.                    | Pass: authorize before reuse and recheck publication, deny internal paths, test A/B/visitor. No Shared page policy change. |

**Dependencies and gates:** Design passes. Implementation requires 011 (6.3) to publish optional `coverUrl`, distinguish pending from current keys and retire old access. Dimensions are a 013 addition, not assumed in 011. Check that publication invalidates affected article reads. No dependency on 014. No new file convention or Analyzer code. Architecture tests keep sharp and Storage out of browser imports.

## Project Structure

### Documentation (this feature)

`specs/013-responsive-images/`: [Phase 0 research](research.md), [Phase 1 model](data-model.md), [interface](contracts/interface.md), [verification](quickstart.md) and this plan.

### Source Code (repository root)

| Area             | Source and tests for implementation                                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Image sizes      | `packages/storage/src/storage.ts`, `packages/storage/src/index.ts`, `packages/storage/src/__tests__/storage.test.ts`: format parsing, exact widths, signatures, eviction and paused writes.                                                |
| Markup           | `packages/ui/src/image.ts`, `packages/ui/src/__tests__/image.test.ts`: width lists, deduplication, priority and density regression.                                                                                                        |
| Publication      | `apps/realworld/modules/articles/services/articles.ts`, `apps/realworld/modules/articles/domain/model.ts`, `apps/realworld/modules/articles/domain/record.ts`: pair oriented measurements with the published URL through the Identity Map. |
| Serving and Page | `apps/realworld/app/uploads/[...key]/route.ts` denies internal access; apply current-key checks at 011's cover serving boundary. `apps/realworld/app/article/[slug]/page.tsx` renders the optional cover.                                  |
| Acceptance       | New `apps/realworld/test/responsive-images.test.ts`, existing `apps/realworld/test/article.test.ts`, `apps/realworld/test/architecture.test.ts`: publication, race, permissions, markup and import checks.                                 |

**Structure Decision**: Keep layout choices in the Page and key retirement in the existing publication flow. Only validated public data crosses the Loader.

**Release**: Follow the quickstart. Update `apps/docs/content/docs/storage.mdx` and `apps/docs/content/docs/ui.mdx` with realworld `<include>` samples only, `README.md`, `packages/storage/README.md`, `packages/ui/README.md` and the Image size definition in `CONTEXT.md`. Regenerate API pages. No required app migration. Update 2.9 and 7.1 in `ROADMAP.md` only after acceptance and checks pass.

## Complexity Tracking

No constitutional exceptions.
