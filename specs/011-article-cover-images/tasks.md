# Tasks: Article cover images

**Input**: `specs/011-article-cover-images/` on `effect-4`. **Prerequisites**: [plan](plan.md), [spec](spec.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [quickstart](quickstart.md).

**Tests**: The constitution requires package and realworld coverage. Write each pair first. Confirm the new assertions fail for the intended reason before implementation. Rerun both suites at each checkpoint.

## Format: ID, parallel marker, story, action

`[P]` marks independent work within a phase. `[USn]` maps to the numbered story. Paths start at the repository root. Model citations use the exact field or descriptive label in the local `data-model.md`; a space in a label is not a proposed identifier.

## Phase 1: Setup (Shared Infrastructure)

Require 010 and its 009 dependency. Use a disposable Postgres database only: the suite drops tables. No dependency on 012.

- [x] T001 Verify 010 and reserve the next free Migration id after checking the current sequence in `specs/010-multipart-uploads/quickstart.md`, `apps/realworld/modules/shared/services/migrations/0005_session_epoch.ts`.
- [x] T002 Prepare a shared testAppOn scenario runner for every story on SQLite and disposable Postgres with memory Storage and two authors in `apps/realworld/test/support.ts`, `apps/realworld/test/postgres.test.ts`.

## Phase 2: Foundational (Blocking Prerequisites)

Complete these shared changes before starting any story.

- [x] T003 Test upgrades from text-only rows, unmatched targets and invalid cover combinations on both Dialects in `apps/realworld/test/postgres.test.ts`.
- [x] T004 Add a forward Migration with ownership-safe backfill, reference checks and a durable retirement list using the reserved id in `apps/realworld/modules/shared/services/migrations/0006_article_covers.ts`. Apply `data-model.md` `articles.cover_key`; `data-model.md` `drafts.author_id`; `data-model.md` `drafts.target`; `data-model.md` `drafts.article_id`; `data-model.md` `drafts.cover_action`; `data-model.md` `drafts.cover_key`; `data-model.md` `drafts.revision`.
- [x] T005 Separate public Article and private editor Schemas and update Record Type and exports without exposing writeable keys in `apps/realworld/modules/articles/domain/model.ts`, `apps/realworld/modules/articles/domain/record.ts`, `apps/realworld/modules/articles/index.ts`. Apply `data-model.md` `Article.coverUrl`; `data-model.md` `drafts.cover_action`; `data-model.md` `drafts.cover_key`; `data-model.md` `drafts.revision`; `data-model.md` `Private editor result.previewUrl`.

**Checkpoint**: Build the changed packages and rerun baseline tests. Resolve regressions before Phase 3.

## Phase 3: User Story 1 - Publish an article with or without a cover (Priority: P1)

**Goal**: Publish new and existing articles with or without a cover (FR-001, FR-004, FR-007).

**Independent Test**: Start with one existing text-only article. Publish one new article with a PNG and another without one. Open all three as a signed-out reader. Check the first fresh Page and REST answer on both Dialects. A text-only edit retains the current cover and absent covers render no placeholder.

### Tests for User Story 1

- [x] T006 [P] [US1] Test original and width-based Image delivery with fresh object keys on disk and memory in `packages/storage/src/__tests__/storage.test.ts`.
- [x] T007 [P] [US1] Test existing and new text-only articles, PNG publication, add, keep and rename on both Dialects. Warm shared paths before each write. Compare two accounts and a signed-out visitor before and after anonymous revalidation. Assert Session bypass and private, no-store, correct first fresh HTML, Loader data and REST, and no stale slug or cover in `apps/realworld/test/postgres.test.ts`, `apps/realworld/test/article.test.ts`, `apps/realworld/test/page-cache.test.ts`.

### Implementation for User Story 1

- [x] T008 [US1] Restrict public file access to canonical avatars before staging. Bind 010 independently of avatar quota. Verify owner, immutable target and revision under lock, reject stale or missing targets, then stage validated files with compensation and return the acknowledged revision in `apps/realworld/app/uploads/[...key]/route.ts`, `apps/realworld/modules/articles/services/policy.ts`, `apps/realworld/server.ts`, `apps/realworld/server/drafts-api.rpc.ts`, `apps/realworld/modules/articles/services/drafts.ts`. Apply `data-model.md` `drafts.author_id`; `data-model.md` `drafts.target`; `data-model.md` `drafts.article_id`; `data-model.md` `drafts.cover_key`; `data-model.md` `drafts.revision`.
- [x] T009 [US1] Recheck owner, target and revision in the publication transaction. Publish and consume the draft atomically; preserve ordinary REST writes and move retained targets on rename. After commit invalidate old and new article paths, Home and affected tags across Locale segments before acknowledgment. Preserve Session bypass and anonymous revalidation in `apps/realworld/modules/articles/services/articles.ts`, `apps/realworld/server/articles-api.rpc.ts`. Apply `data-model.md` `articles.cover_key`; `data-model.md` `drafts.cover_action`; `data-model.md` `drafts.revision`; `data-model.md` `drafts.target`.
- [x] T010 [US1] Project only versioned live URLs, check current references for originals and widths, require revalidation and deny retired references in `apps/realworld/modules/articles/services/articles.ts`, `apps/realworld/app/covers/[id]/route.ts`. Apply `data-model.md` `Article.coverUrl`; `data-model.md` `articles.cover_key`.
- [x] T011 [US1] Wire editor selection and current cover display, await pending saves before publish and conditionally render Image on the article Page in `apps/realworld/app/(guarded)/editor/_editor.tsx`, `apps/realworld/app/article/[slug]/page.tsx`. Apply `data-model.md` `Article.coverUrl`; `data-model.md` `drafts.revision`.

**Checkpoint**: Run US1 independently with fresh data. Check the first fresh Page and REST answer on both Dialects. A text-only edit retains the current cover and absent covers render no placeholder.

## Phase 4: User Story 2 - Keep a proposed change private (Priority: P1)

**Goal**: Restore private changes without exposing them to readers (FR-002, FR-003, FR-007).

**Independent Test**: Give author A a published article with cover A and a Saved draft proposing cover B. Compare the editor, public article and direct image access as A, member B and a signed-out reader. For new, replacement and removal drafts only A can see pending intent. Shared and direct reads reveal no private data to B or visitors before or after revalidation.

### Tests for User Story 2

- [x] T012 [P] [US2] Test inaccessible file aliases, encoded keys, internal sizes and private response headers in `packages/storage/src/__tests__/storage.test.ts`.
- [x] T013 [P] [US2] Exercise direct writes and previews as both members and anonymous, inspect HTML, Loader data and API before and after anonymous refresh on both Dialects. When 022 is available, export at both points and assert no private choices, keys, preview URLs or draft bytes in any artifact (FR-003). Otherwise report the export check as not applicable, without blocking 011. Use `apps/realworld/test/postgres.test.ts`, `apps/realworld/test/page-cache.test.ts`, `apps/realworld/test/server.test.ts`.

### Implementation for User Story 2

- [x] T014 [US2] Reuse T008 ownership, target and revision checks for all draft commands, preserve omitted intent and implement keep, remove and discard in `apps/realworld/modules/articles/services/policy.ts`, `apps/realworld/modules/articles/services/drafts.ts`, `apps/realworld/server/drafts-api.rpc.ts`. Apply `data-model.md` `drafts.author_id`; `data-model.md` `drafts.target`; `data-model.md` `drafts.article_id`; `data-model.md` `drafts.cover_action`; `data-model.md` `drafts.revision`.
- [x] T015 [US2] Serve only current owner previews with private, no-store and opaque not-found refusals; block Storage aliases and test import rules in `apps/realworld/app/draft-covers/[id]/route.ts`, `apps/realworld/app/uploads/[...key]/route.ts`, `apps/realworld/test/architecture.test.ts`. Apply `data-model.md` `drafts.cover_key`; `data-model.md` `Private editor result.previewUrl`.
- [x] T016 [US2] Serialize autosaves, restore private choices and explicit removal separately from published data, and surface typed conflicts in `apps/realworld/modules/shared/loaders.ts`, `apps/realworld/app/(guarded)/editor/_editor.tsx`. Apply `data-model.md` `Private editor result.text`; `data-model.md` `Private editor result.target identity`; `data-model.md` `Private editor result.revision`; `data-model.md` `Private editor result.previewUrl`; `data-model.md` `drafts.cover_action`.

**Checkpoint**: Run US2 independently with fresh data. For new, replacement and removal drafts only A can see pending intent. Shared and direct reads reveal no private data to B or visitors before or after revalidation.

## Phase 5: User Story 3 - Replace or retire a cover (Priority: P2)

**Goal**: Retire only unreferenced files after successful changes (FR-004–007).

**Independent Test**: Start each case with an article and its own cover. Record the original image address. Separately publish a replacement, publish removal, fail a change and delete the article. Keep another author's cover as a control. Old originals and sizes return 404 immediately. Failed changes preserve live bytes, valid drafts and unrelated files. Repeat on both Dialects.

### Tests for User Story 3

- [x] T017 [P] [US3] Test deletion of originals and Image sizes, repeated deletion and races with resizing on disk and memory in `packages/storage/src/__tests__/storage.test.ts`.
- [x] T018 [P] [US3] Test supersession, discard, replacement, removal, deletion, stale saves, failed publish, invalid bytes and retry with another author as control in `apps/realworld/test/postgres.test.ts`, `apps/realworld/test/articles.test.ts`, `apps/realworld/test/page-cache.test.ts`.

### Implementation for User Story 3

- [x] T019 [US3] Record displaced keys transactionally on every transition including REST and My articles deletion, deleting associated drafts without recreating stale targets in `apps/realworld/modules/articles/services/articles.ts`, `apps/realworld/modules/articles/services/drafts.ts`. Apply `data-model.md` `articles.cover_key`; `data-model.md` `drafts.article_id`; `data-model.md` `drafts.cover_key`; `data-model.md` `drafts.cover_action`.
- [x] T020 [US3] Recheck both tables, delete originals and sizes immediately after commit and retry durable retirements; compensate interrupted staging and return cover issues in `apps/realworld/modules/articles/services/drafts.ts`, `apps/realworld/modules/articles/services/articles.ts`, `apps/realworld/server/drafts-api.rpc.ts`. Apply `data-model.md` `drafts.cover_key`; `data-model.md` `articles.cover_key`.
- [x] T021 [US3] Apply T009 invalidation to replacement, removal and deletion, including REST and My articles. Confirm no retired reference survives the first fresh read in `apps/realworld/modules/articles/services/articles.ts`, `apps/realworld/server/articles-api.rpc.ts`. Apply `data-model.md` `Article.coverUrl`.

**Checkpoint**: Run US3 independently with fresh data. Old originals and sizes return 404 immediately. Failed changes preserve live bytes, valid drafts and unrelated files. Repeat on both Dialects.

## Phase 6: Polish & Cross-Cutting Concerns

Complete after all three story checkpoints.

- [x] T022 Explain the Migration and editor lifecycle with realworld <include> samples only in `apps/docs/content/docs/storage.mdx`, `apps/docs/content/docs/forms.mdx`.
- [x] T023 Update terminology, README tables and any required app migration notes; regenerate API pages with `pnpm --filter docs generate:api` using the script and guidance in `CONTEXT.md`, `README.md`, `apps/docs/package.json`, `apps/docs/content/docs/upgrading.mdx`, `packages/storage/README.md`.
- [x] T024 Run all scoped package, realworld, Analyzer check and docs commands plus every acceptance case; record failures and skips separately as specified in `AGENTS.md`, `specs/011-article-cover-images/quickstart.md`.
- [x] T025 Only after all checks pass, close 6.3 (1.14 and 2.9) and correct the original limitations in `ROADMAP.md`.

## Scoped verification (2026-12-14)

- Passed: 226 realworld tests across `db`, `articles`, `article`, `server`, `records`, `my-articles`, `page-cache`, `architecture`, `rest` and `auth`. The serial `postgres.test.ts` run passed all 12 tests with SQLite and disposable Postgres 18.7. No database cases skipped.
- Passed: 27 Storage tests, 4 guide tests, Storage and realworld type checks, and `pnpm --filter realworld check`.
- Chromium: selected and previewed a PNG at 375 px without horizontal overflow, published it, then removed, restored and removed the cover at 1280 px. The final article had zero cover images. The command timed out after these observations at 60 seconds. No clean exit recorded.
- After 022: 12 batches (48 exported pages) excluded pending covers before and after revalidation on both Dialects. The serial rerun explicitly bound each database and verified Postgres writes independently. All 12 tests passed. A separate Chrome run verified publication, replacement and removal.

## Dependencies & Execution Order

**Phase dependencies**: Setup → Foundation → story checkpoints → Polish. Require 010 and its 009 dependency. Use a disposable Postgres database only: the suite drops tables. No dependency on 012.

**User story dependencies**: Foundation → US1 → US2 → US3. US2 restores the private reference staged by US1. US3 exercises both reference types and discard.

**Within each story**: Run the marked test-writing tasks together, then implement in ID order. Serialize edits to shared files. Rebuild upstream packages before downstream tests.

## Parallel Example: User Story 1

After the prerequisites for US1, write the package tests in T006 and the Conduit tests in T007 concurrently. Join before T008.

## Parallel Example: User Story 2

After the prerequisites for US2, write the package tests in T012 and the Conduit tests in T013 concurrently. Join before T014.

## Parallel Example: User Story 3

After the prerequisites for US3, write the package tests in T017 and the Conduit tests in T018 concurrently. Join before T019.

## Implementation Strategy

### MVP First (User Story 1)

Complete Phases 1–3 and stop for an isolated demonstration. Publish a PNG or text alone on each Dialect and verify the first reader sees only the live choice.

### Incremental Delivery

Validate US2 and US3 separately, then repeat earlier checks. Do not release the MVP before privacy, regression and documentation checks pass.
