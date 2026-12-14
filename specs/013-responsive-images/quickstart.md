# Verify responsive covers

Run from the repository root after 011 and 013 are implemented. Use Node 24, pnpm 11.1.3, the local SQLite Test app and sharp with AVIF and WebP support. Use a fresh browser profile with zoom 100%, DPR 1 and data saving disabled.

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/storage... --filter=@sleekstack/ui...
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/responsive-images.test.ts test/article.test.ts test/architecture.test.ts
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
pnpm --filter realworld dev
```

1. Open the Vite URL. As author A publish a 1600 × 800 solid blue PNG via 011. Set an uploaded avatar. Open the article as B and signed out. At 432 and 832 CSS px viewport widths confirm actual slots of 400 and 800 px. For each width use a cold AVIF-capable browser and a WebP-only browser (for example Safari 15 on macOS Monterey). Inspect Network and `currentSrc`. Expect one cover request per load, AVIF or WebP respectively. Decode the downloaded bytes, not CSS dimensions: expect 400 × 200 or 800 × 400. Avatar choices remain 1x and 2x.
2. In `test/responsive-images.test.ts` require four first encodes, no extra encodes on four repeats, and matching MIME and sampled blue pixels. Stage red. B and the visitor must still see blue and get 404 for pending original, both formats and internal paths. Publish red. All four fresh requests must decode red, prior URLs must fail. Remove the cover but keep the article published for step 3.
3. For SC-003 open the uncovered article in four fresh contexts: account B at DPR 1 and 2, then a signed-out visitor at DPR 1 and 2. In each, read the article, confirm no cover space or request and verify the visible uploaded author avatar. Check both 1x and 2x descriptors and confirm `currentSrc` selects the matching portrait. Republish a cover and delete the article. Verify no retired sizes remain accessible, including after releasing a paused resize.
4. Exercise the 40 MP boundary with otherwise valid PNGs in `apps/realworld/test/article.test.ts` and `packages/storage/src/__tests__/storage.test.ts`. Below (8000 × 4999) and at (8000 × 5000) the limit, expect publication and successful AVIF and WebP resizing. Above it (8000 × 5001), expect publication rejection with the previous cover unchanged. Test explicit format requests separately against that oversized original in Storage: 422, no original bytes and no cached size.
5. On a new article test a rotated image and a 350 px original. Each advertised width must equal decoded width. Check a linked avatar with remote resizing disabled: original URL only. Compare [the interface](contracts/interface.md) and [lifecycle](data-model.md). Stop Vite with Ctrl+C.
