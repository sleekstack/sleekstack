# 013 research: Responsive images and AVIF

## Browser selection (FR-001, 002, 005)

**Decision:** Add an opt-in width mode to `Image`. Use native `picture` with an AVIF source and a WebP `img`. Supply identical `sizes` and width lists. Reserve the oriented aspect ratio. Keep `priority` for the first visible cover.

**Rationale:** `packages/ui/src/image.ts` currently asks `sized` for two densities and sets eager/high only on request. `apps/realworld/modules/identity/presentation/avatar.tsx` returns no resized URL for links. The [HTML image selection rules](https://html.spec.whatwg.org/multipage/images.html) let browsers skip unsupported types before fetching. Descriptors must match decoded widths.

**Alternatives considered:** `Accept` negotiation adds cache variation. Client measurement delays discovery. Mixing density and width descriptors in one list is invalid. A failed AVIF download is not a browser format fallback: validate encodability before publication.

## Exact dimensions and reuse (FR-001, 003)

**Decision:** Add 400 and 800 to `imageWidths`. Use explicit format queries and keep the old WebP path. At publication, get oriented dimensions from sharp and expose them with the published URL in the article projection. Clamp each offered width to the source before deduplication.

**Rationale:** `packages/storage/src/storage.ts` rounds 400 to 640 and 800 to 828 today. Its `rotate()` and `withoutEnlargement` can also change the actual width. `apps/realworld/modules/shared/loaders.ts` decodes `Article` in both environments. A URL alone cannot establish intrinsic size. [Sharp resize](https://sharp.pixelplumbing.com/api-resize/) keeps proportions when given width alone.

**Alternatives considered:** Browser probes cost an extra request. Per-pixel storage permits unbounded copies. Do not import Node Storage into browser code: pass public dimensions, not a driver.

## Retirement (FR-004)

**Decision:** Require unique publication keys from 011. Check current publication before serving any public cover and again before releasing a generated response. Keep pending keys outside public serving. Use no-store HTTP responses for revocable covers, with server-side Image size reuse.

**Rationale:** `apps/realworld/app/uploads/[...key]/route.ts` delegates arbitrary keys to Storage. Its public headers are immutable for a year. `withKey` serializes writes and resizing inside one Storage instance. `packages/storage/src/__tests__/storage.test.ts` already pauses sharp across a put/delete. Extend that test across formats and reject direct `_sized` requests.

**Alternatives considered:** Reusing a URL leaves browser caches stale. A semaphore alone cannot check publication across processes. Retire access through 011's authoritative state even when physical cleanup must retry. No change to Shared page policy.
