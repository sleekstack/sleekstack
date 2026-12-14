# Research: request rules

## Condition inputs

**Decision:** Add optional `host` and `requestHeaders` fields to the existing rule shapes. Compare URL hostname (no port) and header names without case, values exactly as Fetch exposes them. Require every entry, including explicitly empty values.

**Rationale and evidence:** `packages/start/src/rules.ts` already owns `paramsOf` and `firstMatch`. `packages/start/src/start.ts` holds the original URL before it constructs a rewritten Request. Snapshot its Headers there too. No TanStack routing engine is needed for two synchronous comparisons around existing router matching.

**Alternatives considered:** Middleware runs too late for redirects. Suffix matching admits lookalikes. Forwarded headers would introduce a proxy trust policy. A callback could read the body or depend on mutable state.

## Ordering and response isolation

**Decision:** Select redirects before rewrites, then merge eligible header outputs by case-insensitive name in declaration order. Compute eligibility before Middleware; attach outputs to the individual answer, not the cached Page.

**Rationale and evidence:** `packages/start/src/__tests__/start.test.ts` covers redirect status, alias markers and header order. `Object.assign` in `rules.ts` treats differently cased keys as distinct. Keep `fill` plus raw `url.search` to preserve repeated keys and escapes. `apps/realworld/server.ts` currently redirects every host; scope it and revise the unconditional assertion in `apps/realworld/test/server.test.ts`.

**Alternatives considered:** Re-running conditions on the target would label the wrong path. Mutating a stored response risks carrying the partner label to another visitor. Conditions do not authorize a request.
