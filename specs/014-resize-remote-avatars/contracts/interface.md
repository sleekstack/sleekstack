# 014 interface contract

## Operator and Component

Proposed Config module entries: `CONDUIT_AVATAR_ORIGINS` (comma-separated, default empty), `CONDUIT_AVATAR_MAX_BYTES`, `CONDUIT_AVATAR_MAX_PIXELS`, `CONDUIT_AVATAR_TIMEOUT_MS`. Decode as in `data-model.md`. Invalid explicit settings fail startup. Never send the list or limits to the browser.

`IdentityApi.avatarResizeEnabled()` takes no input and returns a Schema boolean through a Loader declared by the root layout. Use the same result for SSR, hydration and navigation. If unavailable, suppress linked pictures. Give `Avatar` the username alongside the original source. Null renders nothing. Uploads retain local `sized`. When off, keep the direct linked URL. When on, use only `/avatars/{encoded username}?w={width}` for `src` and density choices. No browser retry to the original, including unlisted links. Preserve dimensions, decorative alt, author name and working profile link on failure.

## Controller and server service

`GET /avatars/[username]?w=64` decodes one nonempty username and exactly one positive decimal safe integer width with Effect Schema. Reject extra parameters (including URL overrides) or malformed input with 400. Normalize to Storage `imageWidths` as for uploads. Look up only the public picture field, independent of Session. Verify policy on direct requests too.

Proposed server-only `@sleekstack/storage` function `resizeRemoteImage(source, width, policy)` returns an Effect of WebP bytes with tagged `RemoteDenied`, `RemoteLimit`, `RemoteInvalid` or `RemoteUnavailable` failures. Use scoped resolver, transport and decoder dependencies for deterministic tests. Return 200 `image/webp`, `nosniff`, no-store on success. Disabled, unknown, local upload and denied sources return empty 404. Limit or invalid image returns empty 422, deadline 504, other failures 502. No upstream headers, bodies, redirects or error details pass through.

## Connection invariant

Use HTTPS GET only. Explicitly build Host from the approved URL, request identity encoding and raster types. Never copy request headers, cookies, authorization, referrer or Session. Reject IP literals unless classified public; reject mapped, scoped, translation, transition, private, loopback, link-local, multicast, reserved and other non-global ranges. Fail closed on incomplete DNS results except a confirmed absent address family. Connect only to a validated address with no new lookup, proxy, fallback or pooled socket. Verify TLS against the original host. Resolve relative Location values for 301/302/303/307/308 only. Reject loops, downgrade, credentials and excess hops before dialing. Only 200 identity-encoded PNG, JPEG, GIF or WebP verified by decoder can succeed. Reject excessive declared length immediately and enforce streamed bytes regardless of headers. A single deadline includes queueing and decoding.
