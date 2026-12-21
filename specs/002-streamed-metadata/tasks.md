# Tasks: Streamed Metadata and missing articles

**Input**: `specs/002-streamed-metadata/` on `effect-4`. Use [spec](spec.md), [plan](plan.md), [research](research.md), [model](data-model.md), [contract](contracts/interface.md) and [verification](quickstart.md).

Paths start at the repository root. Citations use the Entity row and field wording. Write tests first, confirm the new behavior fails before implementation and rerun each suite at its checkpoint. [P] identifies independent work in the same group.

## Phase 1: Setup

- [x] T001 Build dependencies and baseline the renderer, router and realworld article suites using `specs/002-streamed-metadata/quickstart.md`. Record existing failures separately.

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T002 [P] Add a controlled stream reader and a document harness that runs the fixed script separately from hydration in `packages/ui/src/__tests__/stream.test.ts`.
- [x] T003 [P] Add blocking and gated variants of the same Conduit article route in `apps/realworld/test/server.test.ts`. Preserve the immediate Metadata assertions as a control and expose shell reads before release.
- [x] T004 Scope the registry and commit state to one render in `packages/ui/src/streaming.ts` and `packages/ui/src/stream.ts` per `data-model.md` (`Document.Render identity`, `Document.phase`, `Document.status`, `Document.shell Head`, `Document.active boundary registry`, `Document.Transfer`). Retain existing no-delta output and cancellation behavior.

**Checkpoint**: Verify the existing stream ordering and blocking controls before starting either story.

## Phase 3: User Story 1 - Identify a delayed article (Priority: P1)

**Goal**: Send the shell first and apply article Metadata before hydration without duplicates or stale updates (FR-001–FR-003, FR-006).

**Independent Test**: Compare a published article with its two-second delayed render. Run swaps with hydration paused. Compare title, description, canonical and every Open Graph key before and after hydration. Abandon a second render and verify the current title stays unchanged (SC-001, SC-003).

### Tests for User Story 1

- [x] T005 [P] [US1] Test depth, stable tie order, fallback removal, unrelated tags, canonical replacement and independent unkeyed entries in `packages/ui/src/__tests__/head.test.ts`.
- [x] T006 [P] [US1] Test nested out-of-order completion, HTML-sensitive text, repeated chunks, reused ids, cancellation, stale roots and the exact CSP digest in `packages/ui/src/__tests__/stream.test.ts`.
- [x] T007 [P] [US1] Compare inline and leftover swap adoption with repeated hydration inputs in `packages/ui/src/__tests__/hydrate.test.ts`.
- [x] T008 [P] [US1] Test the initial header, paused hydration, all four Metadata groups, one article lookup and a discarded document in `apps/realworld/test/server.test.ts`.
- [x] T009 [P] [US1] Verify the Standalone server's CSP permits the emitted fixed script and no per-article executable data in `apps/realworld/test/build.test.ts`.

### Implementation for User Story 1

- [x] T010 [US1] Share validated winner selection between `packages/ui/src/head.ts` and `packages/ui/src/string.ts` per `data-model.md` (`Head contribution.Owner`, `Head contribution.depth`, `Head contribution.stable tree order`, `Head contribution.validated tag`, `Head contribution.attributes`, `Head contribution.text`). Reuse the existing Head keys and escaping policy.
- [x] T011 [US1] Track marker ownership and fallback marks in `packages/ui/src/streaming.ts` and `packages/ui/src/stream.ts` per `data-model.md` (`Boundary.Local id`, `Boundary.parent id`, `Boundary.tree position`, `Boundary.fiber`, `Boundary.paired markers`, `Boundary.active fallback contributions`). Release child work with its owning render.
- [x] T012 [US1] Emit inert winner changes with the body swap in `packages/ui/src/stream.ts` per `data-model.md` (`Outcome.Content plus Head changes`, `Document.shell Head`). Keep `HEAD_HEADER` shell-only and the old chunk shape when no delta is needed.
- [x] T013 [US1] Apply changes in the fixed script and `swapIn` in `packages/ui/src/stream.ts`; adopt completed elements in `packages/ui/src/hydrate.ts` per `data-model.md` (`Document.Render identity`, `Boundary.paired markers`). Remove transport nodes, reject stale writes and recompute `streamScriptHash` from the exact script bytes.
- [x] T014 [US1] Add `apps/realworld/app/article/[slug]/loading.tsx` for the existing `apps/realworld/app/article/[slug]/page.tsx` and `apps/realworld/app/article/[slug]/_metadata.ts` Effect. Use `data-model.md` (`Outcome.Content plus Head changes`) without an extra existence query. Verify `apps/realworld/server.ts` consumes the current hash.

**Checkpoint**: Run T005–T009 against the blocking control and actual deferred article. Do not release the article change before US2 passes.

## Phase 4: User Story 2 - Recognize a missing article (Priority: P1)

**Goal**: Distinguish early absence, late absence, redirects and ordinary failures (FR-004–FR-006).

**Independent Test**: Hold the same missing slug on either side of shell commitment. Expect 404 then 200, one missing Page, no article details or Loading page and a working Home link. A non-missing failure must not display absence (SC-002, SC-003).

### Tests for User Story 2

- [x] T015 [P] [US2] Cover settled pre-shell exits, late NotFound, Redirect, interruption and exactly one unexpected error observation in `packages/router/src/__tests__/stream.test.ts`.
- [x] T016 [P] [US2] Test terminal replacement, interrupted siblings and omitted article Transfer in `packages/ui/src/__tests__/stream.test.ts`.
- [x] T017 [P] [US2] Check remaining templates, direct-child missing marker, base and rewrite restoration before hydration selection in `packages/router/src/__tests__/navigation.test.ts`.
- [x] T018 [P] [US2] Keep a deterministic early 404 in `apps/realworld/test/article.test.ts`; add late 200, one usable navigation, no second request, no article Head or encoded data and an ordinary failure control in `apps/realworld/test/server.test.ts`.

### Implementation for User Story 2

- [x] T019 [US2] Supply a typed missing-render callback alongside `navigateOn` in `packages/router/src/server.ts`. Classify `controlOf` and retain one unexpected failure sink for 003 per `data-model.md` (`Outcome.NotFound`, `Outcome.Redirect target`, `Outcome.ordinary failure`, `Outcome.interruption`). Keep public chunks free of diagnostics.
- [x] T020 [US2] Inspect already settled exits before shell commitment in `packages/ui/src/stream.ts`. Hand early absence to `packages/router/src/server.ts` for the existing 404 render per `data-model.md` (`Document.phase`, `Document.status`). Do not await unresolved boundaries.
- [x] T021 [US2] Implement terminal root replacement and sibling cancellation in `packages/ui/src/stream.ts` per `data-model.md` (`Document.active boundary registry`, `Document.Transfer`, `Boundary.fiber`, `Outcome.NotFound`). Render `apps/realworld/app/not-found.tsx` through the router callback, discard article marks and output only surviving state. Update both swap paths and refresh the script hash.
- [x] T022 [US2] Process terminal swaps before Page selection in `packages/router/src/history.ts` using the existing UI swap path in `packages/ui/src/hydrate.ts` per `data-model.md` (`Document.Render identity`, `Document.phase`). Preserve rewrite and base markers and adopt the missing Page once.

**Checkpoint**: Run T015–T018 and the US1 CSP and adoption tests again. Give 003 the verified failure classification results, not just the callback signature.

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T023 Document timing and status in `apps/docs/content/docs/routing.mdx` with realworld `<include>` samples only. Explain pinned CSP hash migration in `apps/docs/content/docs/upgrading.mdx`. Update `README.md` tables and `CONTEXT.md`; run `pnpm --filter docs generate:api`.
- [x] T024 Run focused and release checks in `specs/002-streamed-metadata/quickstart.md` for UI, router, realworld and docs. Report failed and skipped checks.
- [x] T025 After all checks pass, close 5.2 and amend 2.2 in `ROADMAP.md`.

## Dependencies & Execution Order

Setup → foundation → US1 → US2 → polish. US2 uses the live-root swap from US1. Complete tests before implementation, then follow task order. No external prerequisite. Coordinate `packages/router/src/history.ts` and the routing guide with 001. Only 003's late reporting depends on this work.

## Parallel Example: User Story 1

After T004, run T005–T009 in separate suites for Head, stream, hydration, Conduit and the build.

## Parallel Example: User Story 2

After T014, run T015–T018 in separate suites for control, cleanup, hydration selection and article outcomes.

## Implementation Strategy

**MVP**: Demonstrate US1 with a delayed published article. Add US2 before enabling the change for readers. Validate both P1 stories together, then finish the release checks.
