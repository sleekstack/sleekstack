# Tasks: Font subsets and touch icons

**Input**: `specs/015-font-subsets-icons/` on `effect-4`.

**Prerequisites**: [Plan](plan.md), [spec](spec.md), [research](research.md), [data model](data-model.md), [contract](contracts/interface.md), [quickstart](quickstart.md). Existing `/de` and Site files suffice without 016.

**Tests**: Write package and realworld tests first. Confirm new assertions fail for the intended reason. Paths start at the repository root. `[P]` marks independent work within a group.

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 Add test-only Playwright, fontkit and required typings to `apps/realworld/package.json`. Regenerate `pnpm-lock.yaml` with pnpm. Install Chromium and confirm the test browser has Arial as described in `specs/015-font-subsets-icons/quickstart.md`.
- [x] T002 Verify the existing face paths in `apps/realworld/vite.config.ts`, generate the approved licensed basic and German subsets offline from the local originals, and verify `apps/realworld/public/icon.svg` is readable for US2. No substitute artwork.

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T003 [P] Guard build-only sharp, fontkit, Playwright and Node imports from the client graph in `apps/realworld/test/architecture.test.ts`.
- [x] T004 [P] Prepare isolated client build and served-asset assertions in `apps/realworld/test/build.test.ts`. Keep changed inputs and corrupt outputs in temporary copies, not the original public directory.

**Checkpoint**: Baseline development and Standalone server checks pass. Missing font inputs block US1 acceptance only. US2 can use the existing SVG independently.

## Phase 3: User Story 1 - Read German text while fonts load (Priority: P1)

**Goal**: Advertise each supplied range and keep the German feed readable and stable (FR-001 through FR-003).

**Independent Test**: On `/de` at 390 CSS px check “Titel: Ä Ö Ü ä ö ü ß” (bold 700) and “Text: Ä Ö Ü ä ö ü ß” (regular 400) before loading, after loading and on each single-file failure. Check all 14 pairs per state. On swap require unchanged line counts and at most one pixel of movement for the next preview. Verify an unrestricted face on `/`.

### Tests for User Story 1

- [x] T005 [P] [US1] Test separate ranges for “Ä Ö Ü ä ö ü ß” at both 400 and 700, points, intervals, wildcards, malformed input diagnostics, missing ranges, weight isolation, reordered subsets and legacy fallback metrics in `packages/ui-vite/src/__tests__/fonts.test.ts`.
- [x] T006 [P] [US1] Replace the fixed rule count in `apps/realworld/test/fonts.test.ts` with per-file range, selector, preload and fallback assertions. Use fontkit to verify “Ä Ö Ü ä ö ü ß” in each German cmap at 400 and 700 independently. Compare each weight's combined subset coverage with its original.
- [x] T007 [P] [US1] Seed adjacent German previews in `apps/realworld/test/font-layout.test.ts` with first title “Titel: Ä Ö Ü ä ö ü ß” (bold 700) and description “Text: Ä Ö Ü ä ö ü ß” (regular 400). Assert computed weights. Inspect rendered fonts and screenshots for all 14 pairs before loading, after loading and on each single-file failure in fresh Chromium contexts. Require fallback only for unavailable glyphs and no missing symbols. Compare distinct line tops and next-preview position across the swap.
- [x] T008 [P] [US1] Compare served client-build CSS with dev output for “Ä Ö Ü ä ö ü ß” at both 400 and 700 and verify unrestricted English faces and working font URLs in `apps/realworld/test/build.test.ts`.

### Implementation for User Story 1

- [x] T009 [US1] Extend `FontFile` and `fontsCss` in `packages/ui-vite/src/fonts.ts` per `data-model.md` `FontFile.src`, `FontFile.weight`, `FontFile.style`, `FontFile.preload` and `FontFile.unicodeRange`. Validate before CSS emission, identify the offending file and share output across dev and build.
- [x] T010 [US1] Select the complete metrics source and derive the unrestricted Fallback face in `packages/ui-vite/src/fonts.ts` per `data-model.md` `FontFamily.files`, `FontFamily.metricsSrc` and `FontFamily.files[0].src`. Preserve selector order, swap behavior and the legacy default. Check public exports in `packages/ui-vite/src/index.ts`.
- [x] T011 [US1] Install the four renamed `apps/realworld/public/fonts/conduit-sans-{400,700}-{basic,de}.woff2` files per `data-model.md`. Retain the complete originals and Adobe copyright, and distribute OFL 1.1 with each derivative.
- [x] T012 [US1] Register the supplied ranges and regular metrics reference in `apps/realworld/vite.config.ts` per `data-model.md` `FontFile.unicodeRange`, `FontFile.style`, `FontFile.preload` and `FontFamily.metricsSrc`. Move the body preload to regular basic, retain the brand preload and leave unrelated files unrestricted.
- [x] T013 [US1] Execute the delay, failure and success matrix in `apps/realworld/test/font-layout.test.ts` and CSS checks in `apps/realworld/test/fonts.test.ts` and `apps/realworld/test/build.test.ts`. Record actual faces for “Ä Ö Ü ä ö ü ß” at both 400 and 700 before loading, after loading and on each single-file failure (SC-001). Record line counts and displacement across the swap (SC-002).

**Checkpoint**: Validate the German and English feeds without installing the icon plugin. Missing glyphs, absent Arial or a skipped browser check do not pass.

## Phase 4: User Story 2 - Save Conduit to the home screen (Priority: P2)

**Goal**: Generate verified, current PNGs for every distinct touch icon size without replacing the SVG (FR-004, FR-005).

**Independent Test**: Follow both built home-page links, decode their PNGs and compare pixels with the source at 152 and 180 px. Change the SVG in a temporary build, repeat and verify the original favicon and manifest. Corrupt or remove outputs and require size-specific failures.

### Tests for User Story 2

- [x] T014 [P] [US2] Test opt-in behavior, duplicate and invalid sizes, path containment, source edits, missing SVG, stale bytes, wrong format, broken and mismatched PNGs in `packages/ui-vite/src/__tests__/touch-icons.test.ts`. Exercise dev, client emission, readback and SSR exclusion.
- [x] T015 [P] [US2] Verify development links, matching served PNG dimensions and unchanged SVG favicon and manifest references in `apps/realworld/test/site-files.test.ts`.
- [x] T016 [P] [US2] Follow all touch links from the Standalone server in `apps/realworld/test/build.test.ts`. Compare fully decoded pixels with a fresh SVG render and verify changed links and artwork after an isolated rebuild.

### Implementation for User Story 2

- [x] T017 [US2] Add the typed `touchIcons` plugin and export in `packages/ui-vite/src/touch-icons.ts` and `packages/ui-vite/src/index.ts` per `data-model.md` `Touch icon.sizes` and `Touch icon.size`. Resolve the trusted source inside the public directory and validate before invoking render or inspect callbacks.
- [x] T018 [US2] Build the per-generation output map in `packages/ui-vite/src/touch-icons.ts` per `data-model.md` `Touch icon.verified bytes`, `Touch icon.content digest` and `Touch icon.public href`. Fully inspect PNGs, inject matching links, serve current development bytes and refresh after SVG edits.
- [x] T019 [US2] Emit the verified map only for client builds and check each file again in `writeBundle` in `packages/ui-vite/src/touch-icons.ts` per `data-model.md` `Touch icon.size`, `Touch icon.content digest` and `Touch icon.public href`. Fail with size, path and cause for source, decode or readback errors.
- [x] T020 [US2] Register the plugin in `apps/realworld/vite.config.ts` using `apps/realworld/public/icon.svg` and sharp render and full-decode callbacks per `data-model.md` `Touch icon.sizes` and `Touch icon.verified bytes`. Request 152 and 180 px. Preserve `apps/realworld/index.html` and `apps/realworld/app/manifest.webmanifest/route.ts` icon references.
- [x] T021 [US2] Run both build generations and the output fault cases in `apps/realworld/test/build.test.ts` and `packages/ui-vite/src/__tests__/touch-icons.test.ts`. Verify successful HTTP responses, content types and SC-003 diagnostics.

**Checkpoint**: Both sizes match the latest source. Missing, unreadable and wrong-size outputs fail before release.

## Phase 5: Polish & Cross-Cutting Concerns

- [x] T022 [P] Update `apps/docs/content/docs/vite.mdx` and `apps/docs/content/docs/routing.mdx` with only realworld `<include>` samples for file ranges, metrics and build-time icons.
- [x] T023 [P] Define Font subset and Touch icon in `CONTEXT.md` and update capability tables in `README.md` and `packages/ui-vite/README.md`.
- [x] T024 Run `specs/015-font-subsets-icons/quickstart.md` in full: ui-vite and realworld tests/typechecks, realworld check, API regeneration and docs tests/typecheck/build. Report failures and skipped checks.
- [x] T025 Only after both story checkpoints and T024 pass, update the 2.10 and 2.11 limitations and mark 7.3 complete in `ROADMAP.md`. Preserve unrelated script limitations.

## Verification notes

- T002/T011: Owner approved offline generation. FontTools 4.69.1 reproduced all four Conduit Sans files byte-for-byte. Each weight has 224 basic and 7 German characters, disjoint and identical in union to the 231 original points. Retained the original 2.045 files, copyright and OFL 1.1. The SVG was readable.
- T012: CSS coverage matches each cmap. U+0308 uses a separate range on the same basic file to prevent composed umlauts bypassing Arial. Only the brand and regular basic files preload. The original regular file supplies metrics. The preview stylesheet overrides the template's 600/300 weights with 700/400.
- T013: Google Chrome 159.0.8154.59, 390 CSS px, DPR 1, default zoom. All 10 screenshots and 140 German character-weight probes passed. In every delayed capture both weights used `ArialMT`. After success and either basic failure, all seven letters used `ConduitSans-RegularDE` at 400 and `ConduitSans-BoldDE` at 700. On each DE failure only the affected weight used `ArialMT` for those letters. Basic T used `ConduitSans-RegularBasic` and `ConduitSans-BoldBasic` after release except at the failed basic weight, which used `ArialMT`. No missing symbols (SC-001). Title and description stayed at one line each. The next preview stayed at 578.375 CSS px in every capture, displacement 0 px (SC-002). English loaded unrestricted Titillium Web. Four font tests and the Chrome matrix passed. The isolated Standalone font test matched development CSS and served all font files.
- T021: Development and both Standalone builds served matching 152 and 180 px PNGs. The isolated SVG edit changed both links. Deleted, truncated, stale and wrong-size outputs failed the plugin tests as required.
- T023–T025: Updated the glossary, package tables and guides. The four focused suites passed 33 tests. Only the five unrelated broker cases skipped; they passed separately with the broker enabled. No font or icon checks skipped. Frozen installation, 49 scoped Turbo tasks, Realworld Analyzer, API generation and 11 docs tasks passed.

## Dependencies & Execution Order

Setup → foundation → US1 and US2 → polish. Neither story consumes the other's output. Prefer US1 first. If working concurrently, serialize edits to `apps/realworld/test/build.test.ts`, `apps/realworld/vite.config.ts` and `packages/ui-vite/src/index.ts`. Run tests before implementation in each story. Run isolated builds sequentially when they share an output directory.

## Parallel Example: User Story 1

Run T005, T006, T007 and T008 in parallel against separate files. Join before T009. Verify generated coverage and the OFL notices before T011.

## Parallel Example: User Story 2

Run T014 and T015 beside T016 once T008 releases the build test file. Join before T017. Integrate the app after the plugin passes its package tests.

## Implementation Strategy

**MVP**: Complete setup, foundation and US1. Demonstrate stable German text with delayed and failed fonts. **Incremental delivery**: add US2 independently, rerun US1 against the combined build and finish Phase 5 before marking the roadmap complete.
