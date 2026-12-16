# Tasks: Article queries and editing

## Phase 1: Setup

- [x] T001 Confirm approval against specs/032-evaluate-drizzle-effect/decision.md and check spec.md.

## Phase 2: Foundation

- [x] T002 Pin Drizzle in apps/realworld/package.json and packages/db/package.json and update pnpm-lock.yaml.
- [x] T003 [P] Test mixed rollback on both drivers in `packages/db/src/__tests__/drizzle.test.ts`.
- [x] T004 Implement compile-only builders in packages/db/src/drizzle.ts and export via packages/db/src/index.ts.

## Phase 3: US1 (P1, MVP): Traverse five matches with ties in both directions

- [x] T005 [P] [US1] Test type errors and three pages plus exhaustion in apps/realworld/test/article-queries.test.ts.
- [x] T006 [US1] Define tables in apps/realworld/modules/shared/services/article-schema.ts per data-model.md: Article.id, Article.author_id, Article.created_at, Article.slug, Article.tags.
- [x] T007 [US1] Implement filters and ordering in apps/realworld/modules/articles/services/article-queries.ts and apps/realworld/modules/articles/services/articles.ts per data-model.md: Selection.order, Selection.limit, Selection.offset.

## Phase 4: US2 (P1): Refuse unauthorized changes and rollback failed link saves

- [x] T008 [P] [US2] Test CRUD, ownership, forced tag failures and clearing tags in apps/realworld/test/article-queries.test.ts.
- [x] T009 [US2] Use typed writes inside existing transactions in apps/realworld/modules/articles/services/article-queries.ts and apps/realworld/modules/articles/services/articles.ts.

## Phase 5: Verification

- [x] T010 Document the service path in apps/docs/content/docs/database.mdx and run quickstart.md on both drivers.

## Dependencies and strategy

Setup → foundation → US1 → US2 → verification. Run failing tests before implementation. For US1 prepare T005 alongside package tests. For US2 prepare T008 alongside guide review. Serialize database runs. Deliver the read path first, then verify the second story independently.
