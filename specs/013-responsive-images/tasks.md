# Tasks: Responsive images and AVIF

**Input**: `specs/013-responsive-images/` on `effect-4`.

**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [quickstart](quickstart.md). Requires 011, not 014.

**Tests**: Write package and Conduit tests first. Confirm the new assertions fail for the intended reason before implementation. Paths start at the repository root. `[P]` marks independent work within a group.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Confirm 011 exposes the published URL, isolates pending keys and invalidates article reads in `apps/realworld/modules/articles/services/articles.ts`. Stop if publication or retirement is missing.
- [X] T002 Check sharp AVIF and WebP support and prepare oriented, narrow, blue and red raster inputs in `apps/realworld/test/responsive-images.test.ts` using the Test app.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T003 [P] Test that browser imports cannot reach sharp, Storage or article services in `apps/realworld/test/architecture.test.ts`.
- [X] T004 [P] Test missing, legacy, published and pending-only cover projections through the Loader and Identity Map in `apps/realworld/test/article.test.ts`. At the 40 MP publication boundary accept 8000 × 4999 and 8000 × 5000 originals. Reject 8000 × 5001 without changing the prior URL or dimensions.
- [X] T005 Extend the Article Schema and Record Type together in `apps/realworld/modules/articles/domain/model.ts` and `apps/realworld/modules/articles/domain/record.ts` per `data-model.md` `Cover.coverUrl`, `Cover.coverDimensions`, `Cover.coverDimensions.width` and `Cover.coverDimensions.height`.
- [X] T006 Measure the current original with sharp at publication and on legacy reads in `apps/realworld/modules/articles/services/articles.ts`. Pair measurements with the same publication per `data-model.md` `Cover.coverUrl` and `Cover.coverDimensions`. Reject invalid inputs before changing the pointer.

**Checkpoint**: The public projection contains only the current cover and its oriented dimensions, or neither field.

## Phase 3: User Story 1 - Read an article on different screens (Priority: P1)

**Goal**: Select one correctly sized cover without changing avatar choices (FR-001, FR-002, FR-005).

**Independent Test**: At DPR 1 load a 1600 × 800 cover in cold AVIF-capable and WebP-only browsers at 400 and 800 px slots. Check one transfer per load, matching bytes and 2:1 proportions. Repeat with no cover and both avatar types.

### Tests for User Story 1

- [X] T007 [P] [US1] Test width mode, invalid targets, deduplication, source order, matching sizes, alt, priority and unchanged density output in `packages/ui/src/__tests__/image.test.ts`.
- [X] T008 [P] [US1] Test both drivers for explicit format and width, decoding, orientation, rounding, malformed queries, signatures, legacy fallback and encode failure in `packages/storage/src/__tests__/storage.test.ts`. For explicit AVIF and WebP, resize 8000 × 4999 and 8000 × 5000 successfully. Reject 8000 × 5001 with 422, no original bytes and no cached size (40 MP below/equal/above).
- [X] T009 [P] [US1] Test SSR, hydration, actual decoded widths, a narrow original, absent cover and uploaded versus linked avatars in `apps/realworld/test/responsive-images.test.ts`.

### Implementation for User Story 1

- [X] T010 [P] [US1] Add mutually exclusive responsive and density props in `packages/ui/src/image.ts`. Emit AVIF source and WebP img with matching sizes and descriptors per `data-model.md` `Image size.width`, `Image size.height` and `Image size.format`. Preserve legacy attributes and loading behavior.
- [X] T011 [P] [US1] Extend the width table with 400 and 800, decode explicit query combinations and select the sharp encoder in `packages/storage/src/storage.ts`. Expose public types in `packages/storage/src/index.ts` per `data-model.md` `Image size.normalized width` and `Image size.format`. Preserve implicit WebP and map explicit input and conversion errors to 400 and 422.
- [X] T012 [US1] Enforce current publication and signed access before serving covers in `apps/realworld/app/uploads/[...key]/route.ts`. Block internal paths, preserve sandbox headers and apply no-store to revocable responses per `data-model.md` `Image size.published key` and `Cover.coverUrl`.
- [X] T013 [US1] Render the optional priority cover in `apps/realworld/app/article/[slug]/page.tsx` per `data-model.md` `Cover.coverUrl` and `Cover.coverDimensions`. Match the contract's centered slot to sizes, append parameters safely and omit empty markup.
- [X] T014 [US1] Run the cold-browser matrix in `specs/013-responsive-images/quickstart.md` and compare network responses with `apps/realworld/test/responsive-images.test.ts` (SC-001).

**Checkpoint**: Verify the four loads independently. Do not release until retirement passes.

## Phase 4: User Story 2 - See the current cover (Priority: P1)

**Goal**: Reuse matching copies without exposing pending or retired images (FR-003, FR-004).

**Independent Test**: Use direct image requests from the author, another account and a visitor. Prime four blue copies, repeat, stage red, publish, remove and delete. Verify colors, encode counts, private access and stale URLs. After cover removal and before article deletion, have the second account and signed-out visitor each read the uncovered article at 1x and 2x and verify the uploaded author avatar.

### Tests for User Story 2

- [X] T015 [P] [US2] Exercise cache isolation, missing originals, concurrent hits, paused writes across put/delete, legacy WebP cleanup and unrelated keys on memory and disk in `packages/storage/src/__tests__/storage.test.ts`.
- [X] T016 [P] [US2] Test all readers across pending, failed and successful publication, removal and deletion in `apps/realworld/test/responsive-images.test.ts`. Include direct originals, internal paths, late responses and author-only preview headers. For SC-003 after removal, independently fetch the uncovered article as account B and a signed-out visitor. For each reader assert readable article text, no cover and both 1x and 2x author avatar descriptors. Fetch and decode both URLs per reader and verify the expected portrait.

### Implementation for User Story 2

- [X] T017 [US2] Index kept bytes and check the original under `withKey` in `packages/storage/src/storage.ts` per `data-model.md` `Image size.published key`, `Image size.normalized width`, `Image size.format` and `Image size.bytes`. Complete writes under the permit and purge every width and extension on put or delete.
- [X] T018 [US2] Integrate preparation, atomic publication, article invalidation and retirement on replace/remove/delete in `apps/realworld/modules/articles/services/articles.ts` per `data-model.md` `Cover.coverUrl` and `Image size.published key`. Preserve the old publication on failure and retry cleanup without restoring access.
- [X] T019 [US2] Recheck the authoritative publication before returning generated bytes in `apps/realworld/app/uploads/[...key]/route.ts` per `data-model.md` `Image size.published key`. Return empty 404 for retired keys even after late writes. Keep pending previews on 011's private path.
- [X] T020 [US2] Run the three-reader and paused-write scenarios in `apps/realworld/test/responsive-images.test.ts` and `packages/storage/src/__tests__/storage.test.ts` (SC-002, SC-003). Confirm four repeat hits without re-encoding, zero retired responses and four successful uncovered-article avatar checks (account B and signed-out visitor, each at 1x and 2x).

**Checkpoint**: Re-run US1 with replacement and removal enabled.

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T021 [P] Update `apps/docs/content/docs/storage.mdx` and `apps/docs/content/docs/ui.mdx` with realworld `<include>` samples only. Explain rounding, format errors and publication access.
- [X] T022 [P] Update Image size terminology and capability tables in `CONTEXT.md`, `README.md`, `packages/storage/README.md` and `packages/ui/README.md`.
- [X] T023 Run all commands in `specs/013-responsive-images/quickstart.md`, including API generation, Storage and UI tests/typechecks, realworld tests/typecheck/check and docs tests/typecheck/build. Report failures or skipped checks.
- [X] T024 Only after both acceptance checkpoints and T023 pass, update the 2.9 limitation and mark 7.1 complete in `ROADMAP.md` without closing 7.2.

## Scoped verification

- T005: `ArticleRecord` already derives its fields from `Article.fields`. The hydrated Identity Map test verifies the dimensions.
- T012 and T019: 011 serves published keys at `app/covers/[id]/route.ts`. The avatar-only `/uploads` route already denies both cover and internal paths.
- T014 and T020: Playwright used fresh Chromium contexts with AVIF enabled and disabled via CDP. Each 432 or 832 px viewport fetched one 400 or 800 px cover. After removal both readers loaded only their 1x or 2x portrait. These checks use the app's SSR responses, not a separate Safari installation.
- T022 to T024 remain open by request. Only scoped package builds, typechecks, tests, realworld `check` and guide tests ran. No external database, API generation, global checks or release edits.

## Dependencies & Execution Order

011 → setup → foundation → US1 → US2 → polish. US2 uses the format contract from T011, not Page rendering. Serialize changes to Storage and the upload Controller. Coordinate shared Storage edits with 014; neither feature requires the other. Run tests before implementation in each phase.

## Parallel Example: User Story 1

Run T007, T008 and T009 together. After the failing assertions, run T010 beside T011. Join before T012 and T013.

## Parallel Example: User Story 2

Run T015 against Storage while T016 exercises publication through Conduit. Finish T017 before integrating T018 and T019.

## Implementation Strategy

**MVP**: Demonstrate US1 locally with a fixed published cover after T014. **Incremental delivery**: add US2, repeat both independent tests, then release only after Phase 5. Both stories are P1.
