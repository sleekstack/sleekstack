# Implementation Plan: Font subsets and touch icons

**Branch**: `effect-4` | **Date**: 2026-12-13 | **Spec**: [015](spec.md)

**Input**: `specs/015-font-subsets-icons/spec.md`, roadmap 7.3.

## Summary

Emit each supplied file's character range through `fonts()`. Keep the Fallback face independent of subset order. Generate and verify Conduit's touch icons from its existing SVG during the client build.

## Technical Context

- **Language/Version**: TypeScript 5.8+, Vite 8, Node 24.
- **Primary Dependencies**: `@sleekstack/ui-vite`, existing sharp 0.35 in realworld. Add test-only Playwright for real layout and fontkit for WOFF2 cmap checks in realworld.
- **Storage**: local public fonts and `icon.svg`, emitted client assets. No Db or service.
- **Testing**: Vitest 4, Chromium with Arial, Vite development and Standalone server checks, decoded PNG comparison.
- **Target Platform**: Node builds and browsers on `/de` and `/`.
- **Project Type**: Vite plugin extension plus reference app configuration.
- **Performance Goals**: at 390 CSS px, zero line-count changes and ≤1 px displacement. No duplicate icon per size or unnecessary full-face preload.
- **Constraints**: owner-approved offline FontTools generation only. Keep the original files and distribute the renamed Conduit Sans subsets with Adobe's notice and OFL 1.1. Preserve unrelated faces, original SVG and manifest. No remote fonts or build/runtime conversion.
- **Scale/Scope**: “Ä Ö Ü ä ö ü ß” at both 400 and 700 before loading, after loading and on each single-file failure. Two subset groups per weight and 152 and 180 px icons.

## Constitution Check

| Principle           | Before Phase 0                                   | After Phase 1                                                                                                      |
| ------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| I. Realworld first  | Pass: German preview and saved shortcut.         | Pass: browser positions and actual built links tested in Conduit.                                                  |
| II. One way per job | Pass: ui-vite owns generated CSS and HTML links. | Pass: extend fonts and add opt-in asset generation. No parallel Site file Controller or relevant TanStack library. |
| III. Typed Effects  | Not applicable: Vite configuration only.         | No Component, Loader, RPC or HTTP input change. Typed plugin callbacks fail builds with path and size.             |
| IV. Local defaults  | Pass: local Node assets.                         | Pass: sharp runs in development/build only. No external provider or change to SQLite.                              |
| V. Privacy          | Pass: public artwork and fonts only.             | Pass: no viewer input, Session or Shared page changes. Revalidation comparisons do not apply.                      |

**Dependencies and gates:** No numbered prerequisite. Existing 2.10, 2.11 and `/de` suffice without 016. Generate the four files with `generate-fonts.py` and check the advertised ranges against each cmap. Set the preview title and description to 700 and 400 in `public/fonts/preview.css` after the external theme. Install Chromium and ensure Arial is present in the browser test environment. Keep native imports in Vite config, not the browser graph. Explicit plugin registration introduces no new file conventions or Analyzer codes.

## Project Structure

### Documentation (this feature)

`specs/015-font-subsets-icons/`: [Phase 0 research](research.md), [Phase 1 model](data-model.md), [interface](contracts/interface.md), [verification](quickstart.md) and this plan.

### Source Code (repository root)

| Area       | Source and tests for implementation                                                                                                                                                                                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSS        | `packages/ui-vite/src/fonts.ts` and `packages/ui-vite/src/__tests__/fonts.test.ts`: range validation, omission, order-independent measurements, weight isolation and unchanged legacy output.                                                                                                                                                                                 |
| Assets     | New `packages/ui-vite/src/touch-icons.ts`, export via `packages/ui-vite/src/index.ts`. New `packages/ui-vite/src/__tests__/touch-icons.test.ts` exercises dev/build, duplicates, changed source and readback failures in temporary directories.                                                                                                                               |
| App        | `apps/realworld/vite.config.ts`, `apps/realworld/public/fonts/`, `apps/realworld/package.json`. Read `apps/realworld/public/icon.svg`. Preserve `apps/realworld/index.html` and `apps/realworld/app/manifest.webmanifest/route.ts` references.                                                                                                                                |
| Acceptance | `apps/realworld/test/fonts.test.ts` replaces fixed rule count with per-file assertions. New `apps/realworld/test/font-layout.test.ts` checks rendered preview lines and actual glyph use. `apps/realworld/test/site-files.test.ts` and `apps/realworld/test/build.test.ts` check links, pixels and SVG. `apps/realworld/test/architecture.test.ts` guards build-only imports. |

**Structure Decision**: Use one CSS generator and one verified map of generated icon bytes. Keep image libraries in app configuration and browser measurement in tests.

**Release**: Follow the quickstart. Update `apps/docs/content/docs/vite.mdx` and `apps/docs/content/docs/routing.mdx` with realworld `<include>` samples only, `README.md`, `packages/ui-vite/README.md` and `CONTEXT.md` for Font subset and Touch icon. Regenerate API pages. No required app migration. Update limitations 2.10 and 2.11 and mark 7.3 in `ROADMAP.md` only after acceptance and checks pass.

## Complexity Tracking

No constitutional exceptions.
