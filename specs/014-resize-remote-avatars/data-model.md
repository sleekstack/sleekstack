# 014 data model

## Configuration and identity

- **Approved origin:** canonical `https://host[:port]` in a server-only set. Normalize case, IDNA and default port via URL parsing. Reject wildcards, credentials, paths other than `/`, query, fragment and malformed entries at Layer construction. Empty set disables retrieval. Each port and subdomain needs separate approval.
- **Linked avatar:** current `username` and nullable `image` from the existing public profile. No new persisted field. Null means no picture. Local upload keys bypass remote processing. A remote source must be an absolute HTTPS URL with host, no userinfo, fragment, controls or ambiguous slashes. Preserve its path and query for the approved provider only. Never log the full URL.
- **Policy:** immutable origins plus positive safe integers `maxBytes`, `maxPixels`, `timeoutMs`. Proposed defaults and test values: 2097152 bytes, 4000000 pixels, 3000 ms. Cap redirects at three. No unbounded setting.

## Attempt state

One request owns normalized width, current URL, visited canonical URLs, redirect count, absolute monotonic deadline, remaining bytes and a cancellation scope. No persistent copies or shared reader state.

1. Decode → load current profile → validate source and origin. Reject before DNS if disabled, missing, malformed or unlisted.
2. Resolve → classify every address → select a checked address → connect once. Reject empty, mixed, special-use or changed unsafe answers. Repeat all checks for every redirect, even to the same host. Abort a redirect response without consuming its body. Count any received body bytes against the original budget.
3. Stream → validate format and decoded dimensions → resize without enlargement → release complete output only. Exact byte and pixel limits are valid before the deadline. Reject animated/multipage input. Bound buffered data by the byte ceiling.
4. Refusal, cancellation, timeout, invalid data or provider failure → destroy streams, cancel resolution, kill/reap child, release capacity and discard bytes. Do not retry. A later request starts with new checks and budgets.
