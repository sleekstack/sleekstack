# 015 research: Font subsets and touch icons

## Coverage and measurements (FR-001 to 003)

**Decision:** Add `unicodeRange` per `FontFile` and an optional full-file metrics source per family. Preserve first-file measurement when omitted. With owner approval, generate Conduit Sans offline from the local Source Sans Pro normal 400 and 700 originals. Keep the original regular file as the metrics reference. Do not split fonts at build time.

**Rationale:** `packages/ui-vite/src/fonts.ts` generates both development and build CSS with `fontsCss`. It calculates `size-adjust` from OS/2 average width and scales hhea overrides with that value. Subsetting can change the average even when ascent is unchanged. `apps/realworld/vite.config.ts` currently puts regular first and preloads it. A [unicode-range](https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/unicode-range) restricts selection, not the actual glyphs in a file.

**Alternatives considered:** Family-wide ranges would restrict unrelated weights. Using the first subset for metrics makes file order significant. Shipping the full face as a competing rule can mask missing glyphs. Google Fonts Latin already contains all seven German points; Latin Extended does not separate them. [Adobe 2.045](https://github.com/adobe-fonts/source-sans/releases/tag/2.045R-ro%2F1.095R-it) provides complete faces and reserves “Source”. Retain the release license in `OFL.txt`, preserve copyright and embed the license in each derivative. Use Conduit Sans for CSS and internal names, with distinct PostScript names by weight and group.

## Proving readability

**Decision:** Check supplied cmap coverage and compare actual rendered fonts, line counts and positions in Chromium with the configured local Arial installed. Test “Ä Ö Ü ä ö ü ß” independently at 400 and 700 before loading, after loading and on each single-file failure on `/de`.

**Rationale:** `apps/realworld/test/fonts.test.ts` checks a literal count of 16 rules, two preloads and a WOFF2 signature. None proves glyph selection or layout. `apps/realworld/modules/articles/presentation/preview.tsx` provides the title, description and adjacent preview for measurement.

**Alternatives considered:** DOM text and `document.fonts.check` alone can pass with another font. A synthetic DOM does not measure rendered lines. Use a test-only browser runner, not production instrumentation.

## Icon lifecycle (FR-004, 005)

**Decision:** Add an opt-in Vite plugin beside `fonts`, using an app-supplied rasterizer and PNG verifier backed by existing sharp. Derive content-addressed links from verified bytes, emit once per size, then read back the client output. Test the served files too.

**Rationale:** `apps/realworld/public/icon.svg` has a square 64-unit viewBox. `apps/realworld/index.html` and `apps/realworld/app/manifest.webmanifest/route.ts` already reference it. `packages/ui-vite/src/fonts.ts` demonstrates HTML injection and asset emission. `apps/realworld/test/build.test.ts` already runs the Standalone server.

**Alternatives considered:** Checked-in PNGs drift from the SVG. A Controller per size needs runtime conversion. A mandatory native dependency in ui-vite burdens apps that request no icons. File existence alone cannot detect corruption or incorrect dimensions.
