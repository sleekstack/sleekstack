# 014 research: Linked avatars

## Who selects the URL (FR-001, 002, 006)

**Decision:** Keep the original profile field. In enabled mode render only a same-origin username URL for linked pictures. Fetch the current public profile server-side. Check operator policy there. Keep uploads on their current path. Expose only an enabled boolean via a root Loader.

**Rationale:** `apps/realworld/modules/identity/domain/model.ts` accepts nullable strings. `modules/identity/presentation/avatar.tsx` under that app currently passes remote links unchanged. `apps/realworld/modules/identity/services/identity.ts` already looks up profiles. `apps/realworld/modules/articles/presentation/preview.tsx` renders the author link separately. Image delivery need not block rendering.

**Alternatives considered:** A caller-supplied URL opens general retrieval. Rewriting the stored value breaks editing. Direct fallback on failure can contact a refused source. A build flag can diverge from server settings.

## Authority and transport (FR-003, 004)

**Decision:** Accept only exact canonical HTTPS origins. Resolve all addresses for every hop. Use a reviewed IP parser (`ipaddr.js`, new Storage dependency) plus explicit special-use exclusions based on IANA [IPv4](https://www.iana.org/assignments/iana-ipv4-special-registry/) and [IPv6](https://www.iana.org/assignments/iana-ipv6-special-registry/) registries. Reject the entire answer if any address is unsafe. Pin one checked address to a fresh [Node HTTPS request](https://nodejs.org/api/https.html#httpsrequestoptions-callback), retaining the original host and TLS verification. Handle redirects manually.

**Rationale:** Approval of a name does not authorize all its future addresses. Node supports a custom lookup and disabling pooling. Separate test doubles can count resolutions and actual connection attempts. A new outbound request needs no inbound headers or cookie jar.

**Alternatives considered:** A preliminary lookup followed by normal fetch permits another resolution. Automatic redirects skip policy. Checking the peer only after connect is too late. Reject HTTP entirely rather than introduce insecure exceptions.

## Resource bounds (FR-005, 006)

**Decision:** One monotonic deadline covers resolution, redirects, body and decoding. Stream with a hard byte count. Accept only single-frame raster input. Run sharp in a killable Node child with pixel limits, bounded concurrency and no application secrets. Return complete WebP or an empty failure. No remote cache or automatic retries.

**Rationale:** `packages/storage/src/storage.ts` already uses sharp with `withoutEnlargement`, but its local path returns original bytes on decode failure. That is unsafe here. [Sharp input options](https://sharp.pixelplumbing.com/api-constructor/) allow a lower pixel ceiling. `apps/realworld/test/build.test.ts` starts the packaged server, so exercise the child there too.

**Alternatives considered:** `Content-Length` is optional. Per-hop timeouts multiply latency. Racing a promise does not stop native work. A separate service would break local defaults.
