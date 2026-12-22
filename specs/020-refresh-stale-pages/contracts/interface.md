# 020 interface: Shared page freshness

## Application

`start({ pageCache: { cache: Cache, sessions: [SESSION], stale: 30 } })` opts all numerically revalidated Shared pages into 30 additional seconds. `PageCacheOptions.stale?: number` defaults to 0. Reject negative, nonfinite or unsafe millisecond durations at configuration, naming the option. Zero preserves blocking expiry. `revalidate`, `staticParams`, `prerender` and `revalidatePath(...paths)` keep their call shapes. This is server reuse, not a browser cache directive.

For GET after routing, use the resolved variant in [the model](../data-model.md). Session detection precedes store resolution. Force `Cache-Control: private, no-store` after header merging for Session Pages. Skip sharing for other methods and personalized redirects, cookie-setting rules or private output. Anonymous generation creates fresh request services from a clean GET with resolved public language and origin only. Never copy Cookie, Authorization, arbitrary visitor headers or request-local state.

## Store protocol (proposed structural capability)

Share one optional `pageVersions` capability with 019 on PageStore and CacheStore, forwarded by makeCache. Its base Effect operations are `read(variant, tags)` returning copy and revision and `commit(variant, revision, copy, token?)` returning true if stored, false if superseded. Base-only stores support 019 preparation and blocking expiry without a token.

Positive stale allowance requires the complete optional extension: `claim(variant, revision)` returning owned token or busy/changed, `renew(token)` and `release(token)`. Refresh commits must supply the live token. Reject missing or partial coordination on opt-in. Both built-in stores implement the base and extension. Invalidate uses the same counters and lock order (global, path, variant). Keep infrastructure defects under the existing CacheStore contract. For legacy get/set only stores retain blocking operation with stale disabled; reject stale opt-in without coordination. Do not silently downgrade safety for versioned preparation.

Refresh runs outside visitor lifetime. On typed render failure, redirect, missing result, incomplete transfer, private header or cookie write, discard and release; report a safe failure category, not response data. A later stale request may retry. A waiting visitor receives only a current result or normal live error. `revalidatePath('/tag/travel')` covers all configured origins, locales and searches, never unrelated tags.
