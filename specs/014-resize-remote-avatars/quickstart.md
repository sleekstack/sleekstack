# Verify linked avatars

Run at repository root after implementation with Node 24 and pnpm 11.1.3. Use SQLite and the Test app. New tests must inject a recording resolver and transport, use generated raster bytes and a controlled clock, and deny real outbound connections. No external provider or credentials are required.

```sh
pnpm install --frozen-lockfile
pnpm turbo run test typecheck --filter=@sleekstack/storage...
pnpm --filter @sleekstack/storage exec vitest run src/__tests__/remote-image.test.ts
pnpm turbo run test typecheck --filter=realworld
pnpm --filter realworld check
pnpm --filter realworld exec vitest run test/remote-avatars.test.ts test/architecture.test.ts test/build.test.ts
pnpm --filter docs generate:api
pnpm turbo run test typecheck build --filter=docs
```

1. Seed a linked and an uploaded portrait. Without configuration, assert original linked markup, no provider calls and a working local upload. Enable one exact HTTPS origin in the Test app. Request the seeded user's `/avatars/{username}?w=64` through `app.fetch`. Decode the result with sharp. A 512 px source becomes 64 px and a 32 px source stays 32 px. Confirm the packaged server can run the decoder independently of any developer source tree.
2. Run the [connection contract](contracts/interface.md) matrix: direct requests, wrong scheme/port/subdomain, credentialed URLs, private IPv4/IPv6, mixed answers, changed DNS, redirects to denied targets, loops and one valid redirect. Assert zero prohibited dials, not just error responses. Compare two Sessions. Outbound captures must have no reader headers or cookies. No failure includes provider content.
3. Configure 2097152 bytes, 4000000 pixels and 3000 ms. Exercise exact byte and pixel bounds and one over each, lying or missing length, invalid image, stalled DNS, redirects sharing time and stalled decoding. At the deadline assert cancellation, no partial output and no running child. Immediately repeat with a valid source and expect 200.
4. Check SSR and hydrated feed and profile. Failed pictures must not issue a browser request to the refused origin. Follow the author's name to the profile. Confirm the stored image string remains editable and the uploaded avatar still uses local sizes. See [attempt state](data-model.md).
