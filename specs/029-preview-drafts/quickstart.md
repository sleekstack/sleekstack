# Validate 029

With Node 22, pnpm and workspace dependencies already built, run `pnpm --filter realworld exec vitest run test/draft-preview.test.ts test/draft-preview-export.test.ts`. The tests use in-memory SQLite and inspect temporary files from the CLI snapshot writer with source assets. No app build is needed.

For manual checks in a running Conduit instance:

1. Visit `/editor` before typing. Preview should report no save. Enter a title and Markdown, wait for autosave, then preview. Check formatting and close the tab. Confirm pending changes remain in the editor.
2. Repeat on `/editor/<slug>`. Compare the public article. Publish from the editor, then reload preview. No saved text should remain.
3. Open both addresses as another account and signed out. Check Home and the tag before and after another tagged publication. Inspect the encoded Loader data and head as well as visible text.
4. Repeat under `/de`, with keyboard navigation and at phone width. Check focus, wrapping, contrast and console errors.

## Evidence, 2026-12-15

- Red: the initial three tests failed on missing pages and unknown export routes. Additional denial and renamed-slug checks exposed 500 responses. Both now return 404.
- Green: four Vitest cases cover both targets, a held save request, two accounts, a visitor, logout, publication and isolation. `prerenderReport` stored four anonymous pages. The CLI snapshot helper read four actual HTML files and their assets per phase. All four preview addresses were rejected as guarded.
- Chromium, temporary SSR probe: Enter at 390 px in German and click at 1200 px in English opened a new tab. The saved Markdown appeared. Closing the tab preserved unsaved textarea input. Link height was 44 px. No preview overflow or console errors.
- Scoped TypeScript diagnostics and Prettier passed. No shared production build, global checks, external databases or full docs build. Source assets were used for the snapshot test.

### Final preview link contrast: PASS

Built a temporary copy of Conduit with `sleekstack build` and served it with in-memory SQLite. Chromium 160 loaded the RealWorld theme and `conduit.css`. After hydration, the computed colors matched on `/editor` at 1200 px and `/de/editor` at 390 px. No browser errors occurred.

| State                                   | Text      | Background | Contrast |
| --------------------------------------- | --------- | ---------- | -------- |
| Idle                                    | `#55595c` | `#ffffff`  | 7.07:1   |
| Keyboard focus (Tab from the tag field) | `#ffffff` | `#55595c`  | 7.07:1   |
| Pointer hover without focus             | `#ffffff` | `#55595c`  | 7.07:1   |

All three states exceed the WCAG AA text minimum of 4.5:1. The 2 px solid `#164c1f` focus outline measured 10.06:1 against white. Removing the inline color override resolved the previous 1.79:1 hover contrast. No further link change was needed.
