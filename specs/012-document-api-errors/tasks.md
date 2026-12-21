# Tasks: OpenAPI summaries and error responses

**Input**: `specs/012-document-api-errors/` on `effect-4`. **Prerequisites**: [plan](plan.md), [spec](spec.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [quickstart](quickstart.md).

**Tests**: The constitution requires package and realworld coverage. Write each pair first. Confirm the new assertions fail for the intended reason before implementation. Rerun both suites at each checkpoint.

## Format: ID, parallel marker, story, action

`[P]` marks independent work within a phase. `[USn]` maps to the numbered story. Paths start at the repository root. Model citations use the exact field or descriptive label in the local `data-model.md`; a space in a label is not a proposed identifier.

## Phase 1: Setup (Shared Infrastructure)

Independent of 009–011. Read the current Article success Schema including optional coverUrl when present.

- [x] T001 Capture existing JSON and no-script HTML responses for unselected methods, including generic defaults, run success and prefix tests, then locate the article declarations in `packages/start/src/__tests__/openapi.test.ts`, `apps/realworld/test/server.test.ts`, `apps/realworld/app/api/articles/[slug]/route.ts`.

## Phase 2: Foundational (Blocking Prerequisites)

Complete these shared changes before starting any story.

- [x] T002 Add named and class fixture coverage for methods lacking optional metadata, preserving existing dispatch in `packages/analyze/src/__tests__/controllers.test.ts`, `packages/start/src/__tests__/controller-dispatch.test.ts`.
- [x] T003 Define optional server method metadata and a route/method selector returning a public response resolver or undefined without changing dispatch or browser declarations in `packages/analyze/src/controllers.ts`, `packages/start/src/app.ts`, `packages/start/src/openapi.ts`, `packages/start/src/index.ts`. Apply `data-model.md` `Operation.summary`; `data-model.md` `Declared failure.identity`; `data-model.md` `Declared failure.tag`; `data-model.md` `Public response.status`; `data-model.md` `Public response.description`; `data-model.md` `Public response.body Schema`.

**Checkpoint**: Build the changed packages and rerun baseline tests. Resolve regressions before Phase 3.

## Phase 3: User Story 1 - Find the right article operation (Priority: P1)

**Goal**: Identify each operation by its own description and successful answer (FR-001, FR-004, FR-005).

**Independent Test**: Choose a published article. Compare its Controller summaries, `/api/openapi.json` and `/api/docs` with the result of reading the article by slug. Both references distinguish read, slug-changing update and deletion. The live GET returns 200 with the requested slug.

### Tests for User Story 1

- [x] T004 [P] [US1] Test named and class descriptions, multiline inline text, ignored remarks and escaped markup through Analyzer and Vite in `packages/analyze/src/__tests__/controllers.test.ts`, `packages/ui-vite/src/__tests__/server-services.test.ts`.
- [x] T005 [P] [US1] Compare all article summaries and actual GET success with JSON and script-free HTML including resolved Article fields in `apps/realworld/test/server.test.ts`, `apps/realworld/test/rest.test.ts`.

### Implementation for User Story 1

- [x] T006 [US1] Extract only attached method descriptions and emit safe server literals for both Controller forms in `packages/analyze/src/controllers.ts`, `packages/ui-vite/src/server-services.ts`. Apply `data-model.md` `Operation.summary`.
- [x] T007 [US1] Carry summaries into normalized operations while preserving inputs, prefix, ids and success generation; render escaped text from the same document in `packages/start/src/openapi.ts`. Apply `data-model.md` `Operation.normalized path`; `data-model.md` `Operation.lowercase HTTP method`; `data-model.md` `Operation.operationId`; `data-model.md` `Operation.params`; `data-model.md` `Operation.query`; `data-model.md` `Operation.body`; `data-model.md` `Operation.success`; `data-model.md` `Operation.summary`; `data-model.md` `Document.paths`.
- [x] T008 [US1] Verify existing article JSDoc is the sole summary source and connect both reference Controllers to shared options without changing request behavior in `apps/realworld/app/api/articles/[slug]/route.ts`, `apps/realworld/app/api/_openapi.ts`, `apps/realworld/app/api/openapi.json/route.ts`, `apps/realworld/app/api/docs/route.ts`. Apply `data-model.md` `Operation.summary`.

**Checkpoint**: Run US1 independently with fresh data. Both references distinguish read, slug-changing update and deletion. The live GET returns 200 with the requested slug.

## Phase 4: User Story 2 - Distinguish a missing article from invalid edits (Priority: P1)

**Goal**: Describe only declared public failures for each operation (FR-002–005).

**Independent Test**: Request a known absent slug. Separately, as the owner of an existing article, submit a blank title. Compare each actual response with both references for its own method. Also check authenticated valid PUT to an absent slug, anonymous PUT and other-member PUT against both references. Verify refusal bodies and unchanged article.

### Tests for User Story 2

- [x] T009 [P] [US2] Test readable aliases, mixed unions, unsupported failures, missing mappings, status grouping and no internal payloads. Compare JSON and HTML against T001 with no selector and with an unselected neighbor. Require success only for a selected method with no mapped failures in `packages/analyze/src/__tests__/typeSchema.test.ts`, `packages/start/src/__tests__/openapi.test.ts`.
- [x] T010 [P] [US2] Compare live GET 404 and PUT 422, 401 and 403 with JSON and HTML. Also send an authenticated valid PUT to an absent slug and match PUT 404 errors.article with both references, with no write (FR-003). Using only script-free HTML, assert 404 directs readers to stop the lookup and 422 to correct the named field (SC-003). Exclude write-only statuses on GET and validation on DELETE in `apps/realworld/test/rest.test.ts`, `apps/realworld/test/server.test.ts`.

### Implementation for User Story 2

- [x] T011 [US2] Extract supported declared Schema members independently from Effect and Gen and emit identities only on the server without tightening validation in `packages/analyze/src/typeSchema.ts`, `packages/analyze/src/controllers.ts`, `packages/ui-vite/src/server-services.ts`. Apply `data-model.md` `Declared failure.identity`; `data-model.md` `Declared failure.tag`.
- [x] T012 [US2] Select article slug GET, PUT and DELETE independently of failure count. Share public descriptors with Defaults, include 404 stop-lookup and 422 field-correction guidance and map article-specific message lists, token failures and validation fields by operation without exposing tagged errors in `apps/realworld/errors.ts`, `apps/realworld/app/api/_defaults.ts`, `apps/realworld/app/api/_openapi.ts`. Apply `data-model.md` `Public response.status`; `data-model.md` `Public response.description`; `data-model.md` `Public response.body Schema`.
- [x] T013 [US2] Keep legacy JSON and HTML responses for unselected operations. For selected methods only, omit the generic default, group mapped alternatives by status and render every status and escaped schema from JSON in `packages/start/src/openapi.ts`. Apply `data-model.md` `Public response.status`; `data-model.md` `Public response.description`; `data-model.md` `Public response.body Schema`; `data-model.md` `Document.paths`.

**Checkpoint**: Run US2 independently with fresh data. Compare missing GET and authenticated missing PUT, blank-title owner PUT, anonymous PUT and other-member PUT with both references. Verify no mutation and both recovery actions from HTML alone.

## Phase 5: User Story 3 - Keep both references current (Priority: P2)

**Goal**: Refresh both references from one source without stale descriptions or lost alternatives (FR-001, FR-002, FR-004, FR-005).

**Independent Test**: In an isolated Conduit test, change only the article read summary and regenerate the reference. Repeat with the summary absent. Open the readable reference with JavaScript off. Changing or deleting GET documentation affects only GET. Removing one of two same-status shapes preserves the other and every reference resolves.

### Tests for User Story 3

- [x] T014 [P] [US3] Test summary-only invalidation, absent summaries, duplicate and overlapping alternatives, removal through the last declaration without default restoration, unchanged unselected neighbors and conflicting component names in `packages/ui-vite/src/__tests__/server-services.test.ts`, `packages/start/src/__tests__/openapi.test.ts`.
- [x] T015 [P] [US3] Regenerate isolated Conduit sources after changing and removing GET prose; compare both references in development and Standalone server with script disabled in `apps/realworld/test/build.test.ts`, `apps/realworld/test/server.test.ts`.

### Implementation for User Story 3

- [x] T016 [US3] Invalidate discovered server metadata on Controller source edits, including comment-only and removed declarations in `packages/ui-vite/src/server-services.ts`. Apply `data-model.md` `Operation.summary`; `data-model.md` `Declared failure.identity`.
- [x] T017 [US3] Rebuild alternatives and component definitions from current methods, deduplicate equivalent bodies, disambiguate names, rewrite references and expose the same components in HTML in `packages/start/src/openapi.ts`. Apply `data-model.md` `Public response.body Schema`; `data-model.md` `Document.paths`; `data-model.md` `Document.shared components`.

**Checkpoint**: Run US3 independently with fresh data. Changing or deleting GET documentation affects only GET. Removing one of two same-status shapes preserves the other and every reference resolves.

## Phase 6: Polish & Cross-Cutting Concerns

Complete after all three story checkpoints.

- [x] T018 Explain method summaries, per-operation opt-in, legacy defaults and public mappings with Controller and options <include> samples only in `apps/docs/content/docs/controllers.mdx`.
- [x] T019 Update terminology, README tables and any required app migration notes; regenerate API pages with `pnpm --filter docs generate:api` using the script and guidance in `CONTEXT.md`, `README.md`, `apps/docs/package.json`, `apps/docs/content/docs/upgrading.mdx`, `packages/analyze/README.md`, `packages/ui-vite/README.md`, `packages/start/README.md`.
- [x] T020 Run all scoped package, realworld, Analyzer check and docs commands plus every acceptance case; record failures and skips separately as specified in `AGENTS.md`, `specs/012-document-api-errors/quickstart.md`.
- [x] T021 Only after all checks pass, close 6.4 (1.19) and correct the original limitations in `ROADMAP.md`.

## Dependencies & Execution Order

**Phase dependencies**: Setup → Foundation → story checkpoints → Polish. Independent of 009–011. Read the current Article success Schema including optional coverUrl when present.

**User story dependencies**: Foundation → US1 → US2 → US3. Both references need the US1 metadata path. US3 checks refresh and removal of US2 alternatives.

**Within each story**: Run the marked test-writing tasks together, then implement in ID order. Serialize edits to shared files. Rebuild upstream packages before downstream tests.

## Parallel Example: User Story 1

After the prerequisites for US1, write the package tests in T004 and the Conduit tests in T005 concurrently. Join before T006.

## Parallel Example: User Story 2

After the prerequisites for US2, write the package tests in T009 and the Conduit tests in T010 concurrently. Join before T011.

## Parallel Example: User Story 3

After the prerequisites for US3, write the package tests in T014 and the Conduit tests in T015 concurrently. Join before T016.

## Implementation Strategy

### MVP First (User Story 1)

Complete Phases 1–3 and stop for an isolated demonstration. Compare three article summaries and the live successful GET with both references.

### Incremental Delivery

Validate US2 and US3 separately, then repeat earlier checks. Do not release the MVP before privacy, regression and documentation checks pass.

## Script-free acceptance

An independent automated reader used only the rendered `/api/docs` page with JavaScript disabled (HTTP 200).

- Missing article (404): stop the lookup for that slug.
- Invalid title (422): read `errors.title`, correct the title and retry.
