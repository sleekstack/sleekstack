# 015 data model

## Font subset

A `FontFamily` owns ordered files and one Fallback face. Each `FontFile` retains public `src`, weight (default 400), style (default normal) and preload flag. Optional `unicodeRange` is local to that file. Validate comma-separated CSS Unicode points, intervals or trailing wildcards, at most six hex positions, ordered bounds within U+0000 to U+10FFFF. Reject empty or invalid declarations with the file path. Omission emits no descriptor.

For Source Sans Pro normal 400 and 700, supply a basic file and a German file for each weight. German points: U+00C4, U+00D6, U+00DC, U+00DF, U+00E4, U+00F6, U+00FC. Require “Ä Ö Ü ä ö ü ß” in each German cmap. The preview title (700) and description (400) must each contain “Ä Ö Ü ä ö ü ß” before loading, after loading and on each single-file failure. Basic ranges must cover the remaining test text and exclude these points. Retain coverage for other supported characters through supplied ranges. Do not restrict other weights, styles or families.

`metricsSrc` optionally points to the original complete face under the public directory. Otherwise measure `files[0].src`. Derive the Fallback face once from units per em, average width, ascent, descent and line gap. Do not apply a range to it. File reordering must not change explicit metrics. Font state: local fallback → loaded face per character, or continued fallback for failed subsets.

## Touch icon

One trusted local SVG plus a nonempty set of positive integer sizes produces one PNG per distinct size. Reject invalid sizes before rendering. An output has size, verified bytes, content digest and public href. Size and digest determine the filename. A new build reads the current source, not a previous PNG.

Requested → deduplicated → rendered → decoded and checked → linked and emitted → read back and checked. A missing source fails all requested sizes. Missing, unreadable, stale, nonsquare or wrong-size output fails the build with size and path. No database or user-specific state.
