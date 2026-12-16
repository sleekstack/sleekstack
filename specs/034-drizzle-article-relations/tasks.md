# Tasks: Article relations

## Phase 1: Setup

- [x] T001 Confirm approval against specs/032-evaluate-drizzle-effect/decision.md and check spec.md.

## Phase 2: Foundation

- [x] T002 Reuse the approved builders in packages/db/src/drizzle.ts and tables in apps/realworld/modules/shared/services/article-schema.ts.
- [x] T003 [P] Test bound projections on both drivers in `packages/db/src/__tests__/drizzle.test.ts`.
- [x] T004 Check statement instrumentation in apps/realworld/test/article-relations.test.ts.

## Phase 3: US1 (P1, MVP): Keep authors and all tags at page boundaries

- [x] T005 [P] [US1] Test shared authors, empty selections and untagged rows in apps/realworld/test/article-relations.test.ts.
- [x] T006 [US1] Define relations in apps/realworld/modules/shared/services/article-schema.ts per data-model.md: Article.author_id, Article.tags.
- [x] T007 [US1] Implement joined profiles and tag aggregation in apps/realworld/modules/articles/services/article-queries.ts and apps/realworld/modules/articles/services/articles.ts per data-model.md: Page.articlesCount.

## Phase 4: US2 (P1): Verify zero query count difference

- [x] T008 [P] [US2] Test fresh 1/10/50 pages for both author distributions in apps/realworld/test/article-relations.test.ts.
- [x] T009 [US2] Confirm fixed reads in apps/realworld/modules/articles/services/article-queries.ts and record counts and accuracy in quickstart.md.

## Phase 5: Verification

- [x] T010 Document the service path in apps/docs/content/docs/database.mdx and run quickstart.md on both drivers.

## Dependencies and strategy

Setup → foundation → US1 → US2 → verification. Run failing tests before implementation. For US1 prepare T005 alongside package tests. For US2 prepare T008 alongside guide review. Serialize database runs. Deliver the read path first, then verify the second story independently.
