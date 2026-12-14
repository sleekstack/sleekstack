# Implementation Plan: Article cover images

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

**Input**: `specs/011-article-cover-images/spec.md`

## Summary

Publish an optional article cover while keeping pending edits private. Transfer an authorized draft reference in the article transaction and retire displaced files after commit.

## Technical Context

- **Language/Version**: TypeScript ^5.8, Effect ^4.2.1, Node 22.
- **Primary Dependencies**: Conduit articles owns publication and Policy; @sleekstack/storage owns files and Image sizes. Reuse 010, Db, Cache, Pacer and Image.
- **Roadmap dependencies**: 6.3 extends 1.14 and 2.9. Require 010 including 009. No dependency on 012 or responsive images. Keep optional coverUrl compatible with 012 success Schema generation.
- **Storage**: Add proposed apps/realworld/modules/shared/services/migrations/0006_article_covers.ts after checking the next free id. Use SQLite and opt-in Postgres with disk or memory Storage.
- **Testing**: Vitest 4, Conduit Test app, HTTP requests and browser checks in [quickstart.md](quickstart.md).
- **Target Platform**: Node, Vite development and Standalone server, browsers with and without script.
- **Project Type**: pnpm 11.1.3 and Turbo workspace, framework packages and Conduit.
- **Performance Goals**: No byte copy at publication. Invalidate affected shared paths before the next fresh read. No image request without a cover.
- **Constraints**: Authorize direct draft reads and writes. Session pages bypass shared reads and writes with private, no-store. Revalidate without a Session.
- **Scale/Scope**: One published cover per article and one pending choice per Saved draft. No arbitrary URL import or new image formats.

## Constitution Check

### Before Phase 0: PASS for planning

I. Conduit outcome: Publish an optional article cover while keeping pending edits private.

II. Conduit articles owns publication and Policy; @sleekstack/storage owns files and Image sizes. Reuse 010, Db, Cache, Pacer and Image. Extend existing ownership. No new package or competing implementation. Apply the Wrap TanStack assessment in [research.md](research.md).

III. Keep Effect requirements and failures typed. Decode declared inputs before application logic. No message parsing.

IV. Keep Node and SQLite as the local path. No required remote service.

V. Authorize direct draft reads and writes. Session pages bypass shared reads and writes with private, no-store. Revalidate without a Session.

**Entry gate**: 6.3 extends 1.14 and 2.9. Require 010 including 009. No dependency on 012 or responsive images. Keep optional coverUrl compatible with 012 success Schema generation. No conditional evaluation item applies. Implementation depends on the named prerequisites passing their acceptance checks.

## Project Structure

### Documentation (this feature)

`specs/011-article-cover-images/` contains [spec.md](spec.md), [plan.md](plan.md), Phase 0 [research.md](research.md) and Phase 1 [data-model.md](data-model.md), [contracts/interface.md](contracts/interface.md) and [quickstart.md](quickstart.md).

### Source Code (repository root)

Implementation order and ownership (planned changes):

- Extend public and private Schemas separately and preserve Record Type data: `apps/realworld/modules/articles/domain/model.ts`, `apps/realworld/modules/articles/domain/record.ts`, `apps/realworld/modules/articles/index.ts`
- In US1 restrict file aliases before staging, check Policy, revision and references in transactional writes and invalidate warmed pages after commit before acknowledgment. Reuse this path for retirement in US3: `apps/realworld/modules/articles/services/articles.ts`, `apps/realworld/modules/articles/services/drafts.ts`, `apps/realworld/modules/articles/services/policy.ts`
- Bind 010 and coordinate draft saves, publish, discard and delete: `apps/realworld/server.ts`, `apps/realworld/server/drafts-api.rpc.ts`, `apps/realworld/server/articles-api.rpc.ts`, `apps/realworld/modules/shared/loaders.ts`
- Add guarded Controllers (new) and restrict the existing public file Controller: `apps/realworld/app/draft-covers/[id]/route.ts`, `apps/realworld/app/covers/[id]/route.ts`, `apps/realworld/app/uploads/[...key]/route.ts`
- Await saves, restore choices and render only the published URL on the Page: `apps/realworld/app/(guarded)/editor/_editor.tsx`, `apps/realworld/app/article/[slug]/page.tsx`

**Structure Decision**: One published cover per article and one pending choice per Saved draft. No arbitrary URL import or new image formats. Retain App Directory and Module conventions. Do not edit generated declarations or API files.

### Verification and release

- Verify deletion removes original and every Image size on memory and disk: `packages/storage/src/__tests__/storage.test.ts`
- Run identical edit, cleanup, migration and access scenarios per Dialect using testAppOn: `apps/realworld/test/articles.test.ts`, `apps/realworld/test/article.test.ts`, `apps/realworld/test/postgres.test.ts`, `apps/realworld/test/support.ts`
- Compare author, second member and anonymous HTML and Loader data across revalidation from US1 onward; deny private aliases. When 022 is available, inspect static exports for private references and bytes in US2. This check is not a prerequisite for 011: `apps/realworld/test/page-cache.test.ts`, `apps/realworld/test/server.test.ts`, `apps/realworld/test/architecture.test.ts`

Use the scoped commands and acceptance cases in [quickstart.md](quickstart.md). Update `apps/docs/content/docs/storage.mdx`, `apps/docs/content/docs/forms.mdx` with `<include>` samples from realworld only, the root and affected package README tables, and regenerate API pages with `pnpm --filter docs generate:api`. Document Migration order, private URLs and optional coverUrl. Update roadmap 1.14 and 2.9 together. Record required app changes in `apps/docs/content/docs/upgrading.mdx`. Update `CONTEXT.md` for changed terms. Close the roadmap item and correct its original limitation only after all applicable checks pass. Report failures and skips separately.

### Constitution Check after Phase 1: PASS for design

- I and II: The package and realworld checks above cover the same contract. Existing discovery conventions suffice. Test any changed import rules in `apps/realworld/test/architecture.test.ts`. No new Analyzer diagnostic planned.
- III: [Interface](contracts/interface.md) defines the typed boundary and failure behavior. Verify deletion removes original and every Image size on memory and disk.
- IV: Add proposed apps/realworld/modules/shared/services/migrations/0006_article_covers.ts after checking the next free id. Use SQLite and opt-in Postgres with disk or memory Storage.
- V: Compare author, second member and anonymous HTML and Loader data across revalidation; deny private aliases. No implementation or test pass is implied by this design review.

## Complexity Tracking

No constitutional exceptions requested.
