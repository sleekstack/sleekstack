# Tasks: Font subsets and touch icons

**Input**: `specs/015-font-subsets-icons/` on `effect-4`.

**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [quickstart](quickstart.md). Existing `/de` and Site files suffice without 016.

**Tests**: Write package and realworld tests first. Confirm new assertions fail for the intended reason. Paths start at the repository root. `[P]` marks independent work within a group.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Add test-only Playwright, fontkit and required typings to `apps/realworld/package.json`. Regenerate `pnpm-lock.yaml` with pnpm. Install Chromium and confirm the test browser has Arial as described in `specs/015-font-subsets-icons/quickstart.md`.
- [ ] T002 Verify the existing face paths in `apps/realworld/vite.config.ts`, obtain licensed basic and German subsets and declared ranges for US1, and verify `apps/realworld/public/icon.svg` is readable for US2. Do not split fonts or create substitute artwork.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T003 [P] Guard build-only sharp, fontkit, Playwright and Node imports from the client graph in `apps/realworld/test/architecture.test.ts`.
- [X] T004 [P] Prepare isolated client build and served-asset assertions in `apps/realworld/test/build.test.ts`. Keep changed inputs and corrupt outputs in temporary copies, not the original public directory.

**Checkpoint**: Baseline development and Standalone server checks pass. Missing font inputs block US1 acceptance only. US2 can use the existing SVG independently.

## Phase 3: User Story 1 - Read German text while fonts load (Priority: P1)

**Goal**: Advertise each supplied range and keep the German feed readable and stable (FR-001 through FR-003).

**Independent Test**: On `/de` at 390 CSS px check “Titel: Ä Ö Ü ä ö ü ß” (bold 700) and “Text: Ä Ö Ü ä ö ü ß” (regular 400) before loading, after loading and on each single-file failure. Check all 14 pairs per state. On swap require unchanged line counts and at most one pixel of movement for the next preview. Verify an unrestricted face on `/`.

### Tests for User Story 1

- [X] T005 [P] [US1] Test separate ranges for “Ä Ö Ü ä ö ü ß” at both 400 and 700, points, intervals, wildcards, malformed input diagnostics, missing ranges, weight isolation, reordered subsets and legacy fallback metrics in `packages/ui-vite/src/__tests__/fonts.test.ts`.
- [X] T006 [P] [US1] Replace the fixed rule count in `apps/realworld/test/fonts.test.ts` with per-file range, selector, preload and fallback assertions. Use fontkit to verify “Ä Ö Ü ä ö ü ß” in each German cmap at 400 and 700 independently. Compare each weight's combined subset coverage with its original.
- [X] T007 [P] [US1] Seed adjacent German previews in `apps/realworld/test/font-layout.test.ts` with first title “Titel: Ä Ö Ü ä ö ü ß” (bold 700) and description “Text: Ä Ö Ü ä ö ü ß” (regular 400). Assert computed weights. Inspect rendered fonts and screenshots for all 14 pairs before loading, after loading and on each single-file failure in fresh Chromium contexts. Require fallback only for unavailable glyphs and no missing symbols. Compare distinct line tops and next-preview position across the swap.
- [X] T008 [P] [US1] Compare served client-build CSS with dev output for “Ä Ö Ü ä ö ü ß” at both 400 and 700 and verify unrestricted English faces and working font URLs in `apps/realworld/test/build.test.ts`.

### Implementation for User Story 1

- [X] T009 [US1] Extend `FontFile` and `fontsCss` in `packages/ui-vite/src/fonts.ts` per `data-model.md` `FontFile.src`, `FontFile.weight`, `FontFile.style`, `FontFile.preload` and `FontFile.unicodeRange`. Validate before CSS emission, identify the offending file and share output across dev and build.
- [X] T010 [US1] Select the complete metrics source and derive the unrestricted Fallback face in `packages/ui-vite/src/fonts.ts` per `data-model.md` `FontFamily.files`, `FontFamily.metricsSrc` and `FontFamily.files[0].src`. Preserve selector order, swap behavior and the legacy default. Check public exports in `packages/ui-vite/src/index.ts`.
- [ ] T011 [US1] Install the licensed supplied files as `apps/realworld/public/fonts/source-sans-pro-400-basic.woff2`, `apps/realworld/public/fonts/source-sans-pro-400-de.woff2`, `apps/realworld/public/fonts/source-sans-pro-700-basic.woff2` and `apps/realworld/public/fonts/source-sans-pro-700-de.woff2` per `data-model.md` `FontFile.src` and `FontFile.weight`. Retain the complete originals and licensing notices.
- [ ] T012 [US1] Register the supplied ranges and regular metrics reference in `apps/realworld/vite.config.ts` per `data-model.md` `FontFile.unicodeRange`, `FontFile.style`, `FontFile.preload` and `FontFamily.metricsSrc`. Move the body preload to regular basic, retain the brand preload and leave unrelated files unrestricted.
- [ ] T013 [US1] Execute the delay, failure and success matrix in `apps/realworld/test/font-layout.test.ts` and CSS checks in `apps/realworld/test/fonts.test.ts` and `apps/realworld/test/build.test.ts`. Record actual faces for “Ä Ö Ü ä ö ü ß” at both 400 and 700 before loading, after loading and on each single-file failure (SC-001). Record line counts and displacement across the swap (SC-002).

**Checkpoint**: Validate the German and English feeds without installing the icon plugin. Missing glyphs, absent Arial or a skipped browser check do not pass.

## Phase 4: User Story 2 - Save Conduit to the home screen (Priority: P2)

**Goal**: Generate verified, current PNGs for every distinct touch icon size without replacing the SVG (FR-004, FR-005).

**Independent Test**: Follow both built home-page links, decode their PNGs and compare pixels with the source at 152 and 180 px. Change the SVG in a temporary build, repeat and verify the original favicon and manifest. Corrupt or remove outputs and require size-specific failures.

### Tests for User Story 2

- [X] T014 [P] [US2] Test opt-in behavior, duplicate and invalid sizes, path containment, source edits, missing SVG, stale bytes, wrong format, broken and mismatched PNGs in `packages/ui-vite/src/__tests__/touch-icons.test.ts`. Exercise dev, client emission, readback and SSR exclusion.
- [X] T015 [P] [US2] Verify development links, matching served PNG dimensions and unchanged SVG favicon and manifest references in `apps/realworld/test/site-files.test.ts`.
- [X] T016 [P] [US2] Follow all touch links from the Standalone server in `apps/realworld/test/build.test.ts`. Compare fully decoded pixels with a fresh SVG render and verify changed links and artwork after an isolated rebuild.

### Implementation for User Story 2

- [X] T017 [US2] Add the typed `touchIcons` plugin and export in `packages/ui-vite/src/touch-icons.ts` and `packages/ui-vite/src/index.ts` per `data-model.md` `Touch icon.sizes` and `Touch icon.size`. Resolve the trusted source inside the public directory and validate before invoking render or inspect callbacks.
- [X] T018 [US2] Build the per-generation output map in `packages/ui-vite/src/touch-icons.ts` per `data-model.md` `Touch icon.verified bytes`, `Touch icon.content digest` and `Touch icon.public href`. Fully inspect PNGs, inject matching links, serve current development bytes and refresh after SVG edits.
- [X] T019 [US2] Emit the verified map only for client builds and check each file again in `writeBundle` in `packages/ui-vite/src/touch-icons.ts` per `data-model.md` `Touch icon.size`, `Touch icon.content digest` and `Touch icon.public href`. Fail with size, path and cause for source, decode or readback errors.
- [X] T020 [US2] Register the plugin in `apps/realworld/vite.config.ts` using `apps/realworld/public/icon.svg` and sharp render and full-decode callbacks per `data-model.md` `Touch icon.sizes` and `Touch icon.verified bytes`. Request 152 and 180 px. Preserve `apps/realworld/index.html` and `apps/realworld/app/manifest.webmanifest/route.ts` icon references.
- [X] T021 [US2] Run both build generations and the output fault cases in `apps/realworld/test/build.test.ts` and `packages/ui-vite/src/__tests__/touch-icons.test.ts`. Verify successful HTTP responses, content types and SC-003 diagnostics.

**Checkpoint**: Both sizes match the latest source. Missing, unreadable and wrong-size outputs fail before release.

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T022 [P] Update `apps/docs/content/docs/vite.mdx` and `apps/docs/content/docs/routing.mdx` with only realworld `<include>` samples for file ranges, metrics and build-time icons.
- [X] T023 [P] Define Font subset and Touch icon in `CONTEXT.md` and update capability tables in `README.md` and `packages/ui-vite/README.md`.
- [ ] T024 Run `specs/015-font-subsets-icons/quickstart.md` in full: ui-vite and realworld tests/typechecks, realworld check, API regeneration and docs tests/typecheck/build. Report failures and skipped checks.
- [ ] T025 Only after both story checkpoints and T024 pass, update the 2.10 and 2.11 limitations and mark 7.3 complete in `ROADMAP.md`. Preserve unrelated script limitations.

## Verification notes

- T002/T011/T012/T013: Chromium loaded local Arial. Both original Source Sans Pro files contain all seven German characters. No licensed basic or German WOFF2 pair was supplied for either weight. The config uses the originals when all four files are absent and rejects a partial set. Check the configured ranges against the supplied files before acceptance. The two cmap tests and the browser matrix skip without those inputs. The CSS comparison then covers full faces only. SC-001 and SC-002 remain open.
- T021: Development and both Standalone builds served matching 152 and 180 px PNGs. The isolated SVG edit changed both links. Deleted, truncated, stale and wrong-size outputs failed the plugin tests as required.
- T023 through T025 remain for integration. Do not mark the roadmap complete until the subset and release checks pass.

## Dependencies & Execution Order

Setup → foundation → US1 and US2 → polish. Neither story consumes the other's output. Prefer US1 first. If working concurrently, serialize edits to `apps/realworld/test/build.test.ts`, `apps/realworld/vite.config.ts` and `packages/ui-vite/src/index.ts`. Run tests before implementation in each story. Run isolated builds sequentially when they share an output directory.

## Parallel Example: User Story 1

Run T005, T006, T007 and T008 in parallel against separate files. Join before T009. Resolve missing licensed inputs before T011.

## Parallel Example: User Story 2

Run T014 and T015 beside T016 once T008 releases the build test file. Join before T017. Integrate the app after the plugin passes its package tests.

## Implementation Strategy

**MVP**: Complete setup, foundation and US1. Demonstrate stable German text with delayed and failed fonts. **Incremental delivery**: add US2 independently, rerun US1 against the combined build and finish Phase 5 before marking the roadmap complete.
