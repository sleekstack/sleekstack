# Verify font subsets and touch icons

Run from the repository root with Node 24, pnpm 11.1.3, local Arial (including German glyphs) and Playwright. The Chromium installation downloads a browser. Set `PLAYWRIGHT_CHANNEL=chrome` to test installed Google Chrome. Use the same browser build and stable page styles throughout. The app loads the pinned RealWorld theme and Ionicons over HTTPS.

The four Conduit Sans files are checked in. Only to regenerate them, run `uv run --no-project --with 'fonttools[woff]==4.69.1' python specs/015-font-subsets-icons/generate-fonts.py`. This reads the two original WOFF2 files and `OFL.txt` in `apps/realworld/public/fonts/`. Check the printed ranges against `vite.config.ts`. Do not run generation in the app build.

```sh
pnpm install --frozen-lockfile
pnpm --filter realworld exec playwright install chromium
pnpm turbo run test typecheck --filter=@sleekstack/ui-vite...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/fonts.test.ts test/font-layout.test.ts test/site-files.test.ts test/build.test.ts
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

1. Compare development and built `/_sleek/fonts.css`. Check file-specific ranges for normal 400 and 700, unrestricted remaining rules, original metrics, selector order and preloads. On `/` check a full, unrestricted face. Confirm each German cmap covers “Ä Ö Ü ä ö ü ß” independently at 400 and 700 against [the data model](data-model.md).
2. In `test/font-layout.test.ts` seed two adjacent `/de` previews. Use the title “Titel: Ä Ö Ü ä ö ü ß” (bold 700) and description “Text: Ä Ö Ü ä ö ü ß” (regular 400) in the first. Verify both computed weights. At 390 CSS px, DPR 1 and 100% zoom, wait for styles but hold subset requests. Record line counts via distinct Range rectangle tops and the second preview's bounding top. Release requests, await `document.fonts.ready` and two animation frames. Expect unchanged line counts and absolute movement ≤1 CSS px. Repeat in a fresh context for each single-file failure (basic or German at 400 or 700). For SC-001 capture rendered fonts and screenshots before loading, after loading and on each failure. Check “Ä Ö Ü ä ö ü ß” separately at 400 and 700 in every capture (14 pairs per state). Require readable fallback for unavailable glyphs, the intended face for loaded glyphs and no missing symbols. DOM text alone is insufficient.
3. In `test/build.test.ts`, follow all built home-page touch links. Expect exactly two, 152 and 180. Decode each response fully and compare pixels against a fresh render of the SVG. Check favicon and manifest. In an isolated build copy change the SVG color and rebuild: both URLs and pictures must change. Exercise duplicate sizes, missing SVG and deleted, corrupt or wrong-size emitted PNGs in plugin tests. Each bad output must fail verification with the size and path. See [the interface](contracts/interface.md).
