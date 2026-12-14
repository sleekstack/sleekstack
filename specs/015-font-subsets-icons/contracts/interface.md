# 015 interface contract

## `@sleekstack/ui-vite` fonts

Add `FontFile.unicodeRange?: string` and `FontFamily.metricsSrc?: string` to `fonts(families)`. `fontsCss` emits the supplied validated `unicode-range` only on the matching file rule. Preserve `font-display:swap`, weight, style, selectors, preload opt-in and unrestricted Fallback face. Keep `/_sleek/fonts.css` identical in development and the client build for identical inputs. Do not preload the metrics-only file. Keep the brand preload and move the regular body preload to its basic subset. No external font host.

## `@sleekstack/ui-vite` touch icons

Proposed `touchIcons({ src, sizes, render, inspect })` returns a Vite plugin. `src` is a root-relative public SVG path, resolved inside `publicDir`. `sizes` is a readonly number list. `render(svg: Uint8Array, size: number)` returns a Promise of PNG bytes. `inspect(bytes: Uint8Array)` fully decodes and returns a Promise of `{ format, width, height }`. Conduit supplies both callbacks using sharp, rendering the vector at target resolution. Reject any other format or dimensions. No plugin means no new links or assets.

For `/icon.svg` and `[152, 180, 152]`, insert two head links, each with `rel="apple-touch-icon"`, `type="image/png"`, matching `sizes="152x152"` or `sizes="180x180"` and `href="/_sleek/touch-{size}-{digest}.png"`. Preserve `/icon.svg`, its favicon link and manifest entry. Development serves the same generated URLs and regenerates after SVG edits. In the client build share a single verified output map between HTML transformation and asset emission. Skip SSR asset emission. In `writeBundle`, verify each linked file against the expected digest and decode it again. Throw a Vite error naming size, path and cause on failure. Standalone GET must return 200 `image/png` with matching pixels. No new Controller or discovery convention.
