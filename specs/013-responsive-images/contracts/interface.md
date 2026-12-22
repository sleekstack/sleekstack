# 013 interface contract

## Component and article

Extend `@sleekstack/ui` `ImageProps` with optional `responsive: { sizes: string; widths: readonly number[]; url: (src: string, width: number, format: 'avif' | 'webp') => string }`. This mode excludes `sized`. Require a nonempty sizes expression and positive integer targets. `width` and `height` give intrinsic oriented dimensions here. Clamp, sort and deduplicate targets before calling `url`. Emit AVIF `source[type=image/avif]` first and a WebP `img` with `src` set to the smallest WebP. Both lists use `w` and the same `sizes`. Keep alt, dimensions, class, priority and decoding on the image. No duplicate preload. Without `responsive`, preserve existing output.

Conduit pairs the optional 011 `coverUrl` with `coverDimensions` in the Article Schema and Record Type. Omit the element entirely when absent. Use a centered article slot outside narrower text columns, width `min(100vw - 32px, 800px, intrinsic width)` expressed with CSS `calc` and `min`, height auto. Match `sizes` to `(max-width: Npx) calc(100vw - 32px), Mpx` where M is min(800, intrinsic width), N is M + 32. Offer 400 and 800 targets. Use empty alt for a decorative cover beside its title. Do not change Avatar.

## Storage and HTTP

Append `w` and `format` via URL search parameters to the authorized cover URL. GET with `w=400&format=avif` or `w=800&format=webp` returns 200, the corresponding image MIME, sandbox headers and `Cache-Control: no-store` for covers. No `Accept` variation. Explicit format requires one positive integer width and one known format. Decode before resizing. Reject invalid combinations with 400, encode failure with 422, unauthorized, missing, retired or internal keys with 404 and no image. Check authorization before cache access. No original-byte fallback for explicit formats.

Keep unsigned public avatars and private signature checks unchanged. Without format, preserve original GET and existing `?w=` WebP behavior, including legacy decode fallback. The enlarged width list changes rounding for some requests, not the avatar density API. Put and delete purge both extensions including legacy WebP files.
