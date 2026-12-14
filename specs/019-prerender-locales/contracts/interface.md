# Interface: localized prerendering

## Selection and reporting

- Add optional explicit prerender locales to start Page cache options. Conduit supplies en with empty Base and de with /de. Default remains one unprefixed target. Resolve the configured origin once, using the existing prerender(origin) argument for an unpinned app. Reject a conflicting origin. Run staticPaths with fresh anonymous services and expand unique paths deterministically. Use neutral paths for revalidateOf and pageTag, localized URLs for rendering.
- Keep app.prerender(origin?) returning the successful localized path list. Add app.prerenderReport(origin?) for per-target outcomes, including failures. No router or cache means no selected paths. The CLI sleekstack prerender [origin] prints successes, names each failed localized path and reason on stderr and exits nonzero for any failure. Continue after a failed target. Preserve support for older apps exposing only the list.
- For /tag/travel and /de/tag/travel set the correct Content-Language and localized title, description, canonical and Open Graph addresses. Use the same Metadata Effect as live rendering. Build URLs from the configured origin and localized path, not preferences. Verify document lang through inDocument. Use a real available asset for any image URL.

Only `prerenderReport` translates a commit result: `true` → `stored`, `false` → `failed` with reason `invalidated`. Report store defects separately as `failed` with reason `store`. Never count skipped commits as successes.

## Foundation privacy checks

Before resolving the store or calling `read`, bypass all shared operations for Sessions and force `Cache-Control: private, no-store` after header merging. Bypass known private, failed, redirect or Set-Cookie results before lookup. Use fresh anonymous services without Cookie or Authorization for discovery, public rendering and revalidation. Never reuse visitor services.

Before `commit`, check final merged headers and router completion again. Reject private or no-store output, Set-Cookie, non-200 status, failed or incomplete bodies and unknown completion. An ineligible response makes no commit call, not a `false` commit.

## Commit and handoff

Use the single optional `pageVersions` capability on CacheStore and PageStore, forwarded by `makeCache`, shared with [020](../../020-refresh-stale-pages/contracts/interface.md#store-protocol-proposed-structural-capability). Both built-in stores implement these Effect operations:

- Before live or prepared rendering, `read(variant, tags)` returns the copy, if any, and a consistent revision (global generation, neutral path generation and variant write sequence). End the transaction before invoking the renderer. Never hold a lock across rendering or body consumption.
- `commit(variant, revision, copy, token?)` returns a boolean. Return `true` only after atomically comparing all three revision components, replacing the copy and tags and advancing the sequence. Return `false` on revision mismatch or loss of required ownership, leaving the current copy untouched. Never retry an old body with a new revision. Propagate store defects separately.
- Invalidation advances the affected counters and deletes tagged copies atomically, even for empty tags. Acquire locks in stable global, path, variant order for all operations. Keep revision records independent of expiring copies.

019 requires `read` and `commit` for localized preparation. Reject unsupported stores before rendering. Keep legacy blocking behavior outside versioned modes. 020 optionally extends the same capability with `claim(variant, revision)`, `renew(token)` and `release(token)` for refresh. Only a current owner may commit with its token. Do not require leases for 019 or add a second protocol.

A completed response must also have a successful router completion outcome for all Deferred loaders, no redirect, not-found, error, abort or cookie. Buffer preparation without delaying normal 021 delivery. Use the same generation records as 020, regardless of which feature lands first. Expose only current committed copies and their generation evidence to 022, which must check again before release. 020 must not extend eligibility after invalidation.

## Shared page agreement with 020, 021 and 022

Use one anonymous variant per configured origin, resolved locale and localized pathname plus ordered query. Encode the tuple without delimiter collisions. Ignore fragments, preference cookies and request-supplied host overrides. Tag every variant with page and page:<locale-neutral pathname> without query. For example, revalidatePath('/tag/travel') drops all languages, origins and searches for that tag.

Check Session presence before any Shared page read or write. Render those requests separately with Cache-Control: private, no-store. Render public work and revalidation with fresh anonymous services and no cookies or authorization. Share only a complete successful 200 without Set-Cookie, with matching HTML, Metadata and encoded Loader data. Invalidation wins over unfinished work. 020 refreshes per variant, 021 commits only completed streams, and 022 consumes only current selected public copies.
