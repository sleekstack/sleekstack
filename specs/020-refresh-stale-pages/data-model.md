# 020 data model

## Variant

Serialize the first four fields in order as a versioned tuple. Never use an arbitrary Host, credentials or preferences.

- `Variant.configuredOrigin`: configured public origin.
- `Variant.resolvedLocale`: resolved public locale, using the configured default for an unprefixed path in segment mode.
- `Variant.publicPathname`: localized public pathname without query or fragment.
- `Variant.search`: original query, preserving order and repeated keys.
- `Variant.tags`: `page` and `page:<matched pathname without Locale segment or query>`.

## Revision

Read all three counters consistently with the entry using 019's `pageVersions.read`. Do not recycle counters while earlier attempts can commit.

- `Revision.global`: global generation, initially zero. Increment on global invalidation even without entries.
- `Revision.path`: locale-neutral path generation, initially zero. Increment on path invalidation even without entries.
- `Revision.sequence`: variant write sequence. A successful `pageVersions.commit` advances it so older results cannot overwrite the winner.

## Copy

Validate all fields with Schema. Treat corrupt or legacy records as misses. Use safe finite epoch milliseconds for deadlines. F is numeric freshness in seconds; S is the stale allowance in seconds, default zero. For `false` retain the existing retention bound with S=0.

- `Copy.version`: supported record format version.
- `Copy.revision`: revision of the stored result.
- `Copy.status`: exactly 200.
- `Copy.headers`: public headers including encoded head; no private headers or cookie writes.
- `Copy.body`: complete anonymous HTML.
- `Copy.transfer`: matching complete encoded Loader data in that HTML, not a second payload.
- `Copy.completedAt`: time of successful render completion.
- `Copy.freshUntil`: completion + 1000F, exclusive.
- `Copy.hardUntil`: completion + 1000(F+S), exclusive.

## RefreshOwner

The optional `claim`/`renew`/`release` extension elects one owner by conditional insert or update in memory or a unique database row. A local Deferred can wake waiters; other processes reread after bounded backoff.

- `RefreshOwner.token`: unique claim token. Only the matching live owner may commit its refresh or release the claim.
- `RefreshOwner.variant`: exact claimed Variant.
- `RefreshOwner.revision`: captured Revision. Ignore ownership after supersession.
- `RefreshOwner.leaseExpiry`: renew before expiry. Stop on ownership loss; expired claims can be replaced.

## State transitions

| At lookup                           | Return                  | Work                                                                                          |
| ----------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------- |
| Session                             | Private live render     | No store access                                                                               |
| now < freshUntil                    | Copy                    | None                                                                                          |
| freshUntil ≤ now < hardUntil        | Same copy immediately   | Elect one refresh; other readers never await its result                                       |
| Absent, invalid, or now ≥ hardUntil | Current render or error | Join an active current refresh then reread, otherwise render; never fall back to expired data |
| Forced preparation                  | Current result          | Ignore hits, capture revision before render                                                   |

On eligible completion atomically compare revision, write body and tags and set remaining TTL. Failure leaves deadlines untouched. On invalidation increment revision and drop tagged copies in one operation. Discard old ownership for lookup. A late completion cannot release a newer owner. Keep generation records independent of expiring copies.
